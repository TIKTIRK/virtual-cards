import uuid
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, Header, Query, Request, Response
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.audit import write_audit
from app.config import settings
from app.crypto import decrypt_pan, derive_cvv, encrypt_pan
from app.db import get_db
from app.deps import get_current_user
from app.errors import api_error
from app.limiter import limiter
from app.models import User
from app.models_cards import Card
from app.models_transactions import Transaction
from app.notifications import notify_card_issued, notify_card_status, notify_decline, notify_money
from app.providers import get_provider
from app.schemas_cards import (
    CardEnvelope, CardIssueIn, CardListOut, CardOut, CardSecrets, RevealIn, RevealOut,
)
from app.schemas_history import DECLINE_TEXT, HistoryOut, TransactionOut
from app.schemas_money import PayIn, TopUpIn, to_cents
from app.security import verify_password

router = APIRouter(prefix="/cards", tags=["cards"])


def _to_out(card: Card) -> CardOut:
    return CardOut(
        id=card.id,
        holder_name=card.holder_name,
        currency=card.currency,
        status=card.status.lower(),
        last4=card.pan_last4,
        balance=card.balance,
        created_at=card.created_at,
    )


def _get_own_card(db: Session, user: User, card_id: uuid.UUID, lock: bool = False) -> Card:
    """Ищет карту ТОЛЬКО среди карт текущего пользователя.
    Чужая карта и несуществующая дают одинаковый ответ 404 (защита от подбора id)."""
    stmt = select(Card).where(Card.id == card_id, Card.user_id == user.id)
    if lock:
        stmt = stmt.with_for_update()      # блокировка строки на время изменения
    card = db.scalar(stmt)
    if card is None:
        raise api_error(404, "CARD_NOT_FOUND", "Карта не найдена")
    return card


@router.get("", response_model=CardListOut)
def list_cards(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    cards = db.scalars(
        select(Card).where(Card.user_id == user.id).order_by(Card.created_at.desc())
    ).all()
    return CardListOut(cards=[_to_out(c) for c in cards])


@router.post("", response_model=CardEnvelope, status_code=201)
def issue_card(
    request: Request,
    data: CardIssueIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    count = db.scalar(select(func.count()).select_from(Card).where(Card.user_id == user.id))
    if count >= settings.max_cards_per_user:
        raise api_error(
            409, "CARD_LIMIT", f"Можно выпустить не более {settings.max_cards_per_user} карт"
        )

    issued = get_provider().issue_card(data.holder_name, data.currency.value)
    card_id = uuid.uuid4()
    card = Card(
        id=card_id,
        user_id=user.id,
        pan_encrypted=encrypt_pan(issued.number, card_id),   # номер в БД только зашифрованным
        pan_last4=issued.number[-4:],
        expiry_month=issued.expiry_month,
        expiry_year=issued.expiry_year,
        holder_name=data.holder_name,
        currency=data.currency.value,
        balance=0,
        status="ACTIVE",
    )
    db.add(card)
    db.flush()
    notify_card_issued(db, user.id, card)
    write_audit(db, request, user.id, "CARD_ISSUED", "card", card_id,
                {"currency": data.currency.value})
    db.commit()                            # карта, уведомление и запись журнала сохраняются вместе
    db.refresh(card)
    return CardEnvelope(card=_to_out(card))


@router.post("/{card_id}/reveal", response_model=RevealOut)
@limiter.limit("10/minute")
def reveal_card(
    request: Request,
    response: Response,
    card_id: uuid.UUID,
    data: RevealIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    card = _get_own_card(db, user, card_id)

    if not verify_password(data.password, user.password_hash):
        write_audit(db, request, user.id, "CARD_REVEAL_FAILED", "card", card_id)
        db.commit()                        # неудачную попытку фиксируем, потом отказываем
        raise api_error(403, "INVALID_PASSWORD", "Неверный пароль")
    if card.status != "ACTIVE":
        raise api_error(409, "CARD_NOT_ACTIVE", "Данные доступны только для активной карты")

    pan = decrypt_pan(card.pan_encrypted, card.id)
    write_audit(db, request, user.id, "CARD_REVEALED", "card", card_id)
    db.commit()

    response.headers["Cache-Control"] = "no-store"   # браузер не должен кэшировать реквизиты
    return RevealOut(card=CardSecrets(
        id=card.id,
        number=" ".join(pan[i:i + 4] for i in range(0, len(pan), 4)),
        holder_name=card.holder_name or "",
        expiry=f"{card.expiry_month:02d}/{str(card.expiry_year)[-2:]}",
        cvv=derive_cvv(pan, card.id),
    ))


def _change_status(
    request: Request, db: Session, user: User, card_id: uuid.UUID,
    allowed_from: str, new_status: str, reason: str | None, action: str,
) -> CardEnvelope:
    card = _get_own_card(db, user, card_id, lock=True)
    if card.status != allowed_from:
        raise api_error(409, "INVALID_STATUS", "Действие недоступно для карты в текущем статусе")
    old_status = card.status
    card.status = new_status
    card.status_reason = reason
    card.status_changed_at = datetime.now(timezone.utc)
    notify_card_status(db, user.id, card, blocked=(new_status == "BLOCKED"))
    write_audit(db, request, user.id, action, "card", card_id,
                {"old_status": old_status, "new_status": new_status, "reason": reason})
    db.commit()
    db.refresh(card)
    return CardEnvelope(card=_to_out(card))


@router.post("/{card_id}/block", response_model=CardEnvelope)
def block_card(
    request: Request, card_id: uuid.UUID,
    user: User = Depends(get_current_user), db: Session = Depends(get_db),
):
    return _change_status(request, db, user, card_id, "ACTIVE", "BLOCKED",
                          "Заблокирована владельцем", "CARD_BLOCKED")


@router.post("/{card_id}/unblock", response_model=CardEnvelope)
def unblock_card(
    request: Request, card_id: uuid.UUID,
    user: User = Depends(get_current_user), db: Session = Depends(get_db),
):
    return _change_status(request, db, user, card_id, "BLOCKED", "ACTIVE",
                          None, "CARD_UNBLOCKED")


# Пополнение и оплата -------------------------------------------------------

def _record_decline(
    db: Session, request: Request, user: User, card: Card, op_type: str,
    amount_cents: int, merchant: str | None, code: str,
) -> None:
    """Сохраняет отклонённую операцию (пополнение или оплату) в историю вместе с причиной."""
    tx_id = uuid.uuid4()
    tx = Transaction(
        id=tx_id, user_id=user.id, card_id=card.id, type=op_type, status="DECLINED",
        amount=amount_cents, currency=card.currency, fee=0, merchant_name=merchant,
        decline_code=code, balance_after=card.balance,
    )
    db.add(tx)
    db.flush()
    notify_decline(db, user.id, card, tx)
    details = {"card_id": str(card.id), "amount": amount_cents,
               "currency": card.currency, "decline_code": code}
    if merchant:
        details["merchant"] = merchant
    write_audit(db, request, user.id,
                "CARD_TOPUP_DECLINED" if op_type == "TOPUP" else "CARD_PAYMENT_DECLINED",
                "transaction", tx_id, details)


def _money_operation(
    request: Request, db: Session, user: User, card_id: uuid.UUID,
    op_type: str, amount_cents: int, merchant: str | None, key: str | None,
) -> Card:
    """Пополнение (TOPUP) или оплата (PAYMENT)"""
    # 1) находим карту и блокируем строку
    card = _get_own_card(db, user, card_id, lock=True)

    # 2) идемпотентность
    if key:
        done = db.scalar(select(Transaction).where(
            Transaction.user_id == user.id, Transaction.idempotency_key == key))
        if done:
            if done.card_id != card.id or done.type != op_type or done.amount != amount_cents:
                raise api_error(409, "IDEMPOTENCY_CONFLICT",
                                "Этот ключ уже использован для другой операции")
            return card                    # повтор: ничего не меняем, отдаём текущее состояние

    # 3) карта должна быть активной
    if card.status != "ACTIVE":
        if card.status == "BLOCKED":
            _record_decline(db, request, user, card, op_type, amount_cents, merchant,
                            "CARD_BLOCKED")
            db.commit()
        raise api_error(409, "CARD_NOT_ACTIVE", "Операции доступны только по активной карте")

    # 4) хватает ли денег
    if op_type == "PAYMENT" and card.balance < amount_cents:
        _record_decline(db, request, user, card, op_type, amount_cents, merchant,
                        "INSUFFICIENT_FUNDS")
        db.commit()
        raise api_error(409, "INSUFFICIENT_FUNDS", "Недостаточно средств на карте")

    # 5) меняем баланс и пишем операцию
    card.balance += amount_cents if op_type == "TOPUP" else -amount_cents
    tx_id = uuid.uuid4()
    tx = Transaction(
        id=tx_id, user_id=user.id, card_id=card.id, type=op_type, status="COMPLETED",
        amount=amount_cents, currency=card.currency, fee=0, merchant_name=merchant,
        balance_after=card.balance, idempotency_key=key,
    )
    details = {"card_id": str(card.id), "amount": amount_cents, "currency": card.currency}
    if merchant:
        details["merchant"] = merchant      # название магазина попадает в журнал
    try:
        db.add(tx)
        db.flush()
        notify_money(db, user.id, card, tx)
        write_audit(db, request, user.id,
                "CARD_TOPUP" if op_type == "TOPUP" else "CARD_PAYMENT",
                "transaction", tx_id, details)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise api_error(409, "OPERATION_CONFLICT", "Операцию не удалось выполнить, повторите попытку")
    db.refresh(card)
    return card


def _clean_key(value: str | None) -> str | None:
    value = (value or "").strip()
    return value or None


@router.post("/{card_id}/top-up", response_model=CardEnvelope)
def top_up_card(
    request: Request,
    card_id: uuid.UUID,
    data: TopUpIn,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key", max_length=64),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    card = _money_operation(request, db, user, card_id, "TOPUP",
                            to_cents(data.amount), None, _clean_key(idempotency_key))
    return CardEnvelope(card=_to_out(card))


@router.post("/{card_id}/pay", response_model=CardEnvelope)
def pay_by_card(
    request: Request,
    card_id: uuid.UUID,
    data: PayIn,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key", max_length=64),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    card = _money_operation(request, db, user, card_id, "PAYMENT",
                            to_cents(data.amount), data.recipient, _clean_key(idempotency_key))
    return CardEnvelope(card=_to_out(card))


# История операций по карте -------------------------------------------------

def _tx_out(tx: Transaction) -> TransactionOut:
    return TransactionOut(
        id=tx.id,
        type=tx.type,
        status=tx.status,
        amount=tx.amount,
        currency=tx.currency,
        merchant_name=tx.merchant_name,
        balance_after=tx.balance_after,
        decline_code=tx.decline_code,
        decline_message=DECLINE_TEXT.get(tx.decline_code) if tx.decline_code else None,
        created_at=tx.created_at,
    )


@router.get("/{card_id}/history", response_model=HistoryOut)
def card_history(
    card_id: uuid.UUID,
    limit: int = Query(50, ge=1, le=100),            # сколько операций вернуть за раз
    offset: int = Query(0, ge=0),                    # сколько пропустить (для следующих страниц)
    op_type: Literal["TOPUP", "PAYMENT", "REFUND", "FEE", "CARD_CLOSE"] | None = Query(
        None, alias="type"),                         # фильтр по типу: ?type=PAYMENT
    op_status: Literal["PENDING", "COMPLETED", "DECLINED", "CANCELLED"] | None = Query(
        None, alias="status"),                       # фильтр по статусу: ?status=DECLINED
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # сначала проверяем, что карта принадлежит пользователю (чужая даёт 404),
    # а в запросе операций на всякий случай фильтруем и по user_id.
    card = _get_own_card(db, user, card_id)
    conditions = [Transaction.card_id == card.id, Transaction.user_id == user.id]
    if op_type:
        conditions.append(Transaction.type == op_type)
    if op_status:
        conditions.append(Transaction.status == op_status)

    total = db.scalar(select(func.count()).select_from(Transaction).where(*conditions))
    rows = db.scalars(
        select(Transaction)
        .where(*conditions)
        .order_by(Transaction.created_at.desc(), Transaction.id.desc())  # новые сверху
        .limit(limit)
        .offset(offset)
    ).all()
    return HistoryOut(
        transactions=[_tx_out(t) for t in rows], total=total, limit=limit, offset=offset
    )
