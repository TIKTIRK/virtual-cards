import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import func, select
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
from app.providers import get_provider
from app.schemas_cards import (
    CardEnvelope, CardIssueIn, CardListOut, CardOut, CardSecrets, RevealIn, RevealOut,
)
from app.security import verify_password

router = APIRouter(prefix="/cards", tags=["cards"])


def _to_out(card: Card) -> CardOut:
    return CardOut(
        id=card.id,
        holder_name=card.holder_name,
        currency=card.currency,
        status=card.status.lower(),
        last4=card.pan_last4,
        created_at=card.created_at,
    )


def _get_own_card(db: Session, user: User, card_id: uuid.UUID, lock: bool = False) -> Card:
    """Ищет карту ТОЛЬКО среди карт текущего пользователя.
    Чужая карта и несуществующая дают одинаковый ответ 404 (защита от подбора id)."""
    stmt = select(Card).where(Card.id == card_id, Card.user_id == user.id)
    if lock:
        stmt = stmt.with_for_update()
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
        pan_encrypted=encrypt_pan(issued.number, card_id),
        pan_last4=issued.number[-4:],
        expiry_month=issued.expiry_month,
        expiry_year=issued.expiry_year,
        holder_name=data.holder_name,
        currency=data.currency.value,
        balance=0,
        status="ACTIVE",
    )
    db.add(card)
    write_audit(db, request, user.id, "CARD_ISSUED", "card", card_id,
                {"currency": data.currency.value})
    db.commit()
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
        db.commit()
        raise api_error(403, "INVALID_PASSWORD", "Неверный пароль")
    if card.status != "ACTIVE":
        raise api_error(409, "CARD_NOT_ACTIVE", "Данные доступны только для активной карты")

    pan = decrypt_pan(card.pan_encrypted, card.id)
    write_audit(db, request, user.id, "CARD_REVEALED", "card", card_id)
    db.commit()

    response.headers["Cache-Control"] = "no-store"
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
