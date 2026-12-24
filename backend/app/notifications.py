"""Создание уведомлений при событиях."""
import uuid

from sqlalchemy.orm import Session

from app.models_cards import Card
from app.models_notifications import Notification
from app.models_transactions import Transaction
from app.schemas_history import DECLINE_TEXT

# вид уведомления для интерфейса: success / info / error
LEVELS = {
    "CARD_ISSUED": "success",
    "CARD_UNBLOCKED": "success",
    "TOPUP": "success",
    "PAYMENT": "success",
    "CARD_BLOCKED": "info",
    "TOPUP_DECLINED": "error",
    "PAYMENT_DECLINED": "error",
}


def level_for(notification_type: str) -> str:
    return LEVELS.get(notification_type, "info")


def format_money(cents: int, currency: str) -> str:
    whole, fraction = divmod(cents, 100)
    return f"{whole:,}".replace(",", " ") + f",{fraction:02d} {currency}"


def add_notification(
    db: Session,
    user_id: uuid.UUID,
    notification_type: str,
    title: str,
    body: str | None = None,
    card_id: uuid.UUID | None = None,
    transaction_id: uuid.UUID | None = None,
) -> None:
    db.add(Notification(
        user_id=user_id,
        type=notification_type,
        title=title,
        body=body,
        card_id=card_id,
        transaction_id=transaction_id,
    ))


def notify_card_issued(db: Session, user_id: uuid.UUID, card: Card) -> None:
    add_notification(
        db, user_id, "CARD_ISSUED", "Карта выпущена",
        f"Виртуальная карта •••• {card.pan_last4} ({card.currency}) готова к использованию",
        card_id=card.id,
    )


def notify_card_status(db: Session, user_id: uuid.UUID, card: Card, blocked: bool) -> None:
    if blocked:
        add_notification(
            db, user_id, "CARD_BLOCKED", "Карта заблокирована",
            f"Карта •••• {card.pan_last4} заблокирована, операции по ней недоступны",
            card_id=card.id,
        )
    else:
        add_notification(
            db, user_id, "CARD_UNBLOCKED", "Карта разблокирована",
            f"Карта •••• {card.pan_last4} снова активна",
            card_id=card.id,
        )


def notify_money(db: Session, user_id: uuid.UUID, card: Card, tx: Transaction) -> None:
    money = format_money(tx.amount, tx.currency)
    balance = format_money(tx.balance_after, tx.currency)
    if tx.type == "TOPUP":
        add_notification(
            db, user_id, "TOPUP", "Пополнение карты",
            f"+{money} на карту •••• {card.pan_last4}. Баланс: {balance}",
            card_id=card.id, transaction_id=tx.id,
        )
    else:
        add_notification(
            db, user_id, "PAYMENT", "Оплата",
            f"-{money}: {tx.merchant_name}. Карта •••• {card.pan_last4}. Баланс: {balance}",
            card_id=card.id, transaction_id=tx.id,
        )


def notify_decline(db: Session, user_id: uuid.UUID, card: Card, tx: Transaction) -> None:
    reason = DECLINE_TEXT.get(tx.decline_code, "Операция отклонена")
    money = format_money(tx.amount, tx.currency)
    target = f": {tx.merchant_name}" if tx.merchant_name else ""
    is_topup = tx.type == "TOPUP"
    add_notification(
        db, user_id,
        "TOPUP_DECLINED" if is_topup else "PAYMENT_DECLINED",
        "Пополнение отклонено" if is_topup else "Платёж отклонён",
        f"{money}{target}. Причина: {reason}. Карта •••• {card.pan_last4}",
        card_id=card.id, transaction_id=tx.id,
    )
