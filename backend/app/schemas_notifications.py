import uuid
from datetime import datetime

from pydantic import BaseModel


class NotificationOut(BaseModel):
    id: uuid.UUID
    type: str                    # CARD_ISSUED, TOPUP, PAYMENT, PAYMENT_DECLINED ...
    level: str                   # success / info / error
    title: str
    body: str | None
    card_id: uuid.UUID | None
    transaction_id: uuid.UUID | None
    is_read: bool
    created_at: datetime


class NotificationEnvelope(BaseModel):
    notification: NotificationOut


class NotificationListOut(BaseModel):
    notifications: list[NotificationOut]
    total: int                   # сколько уведомлений подходит под фильтр
    unread_count: int            # сколько непрочитанных всего


class UnreadCountOut(BaseModel):
    count: int


class OkOut(BaseModel):
    ok: bool = True
    count: int = 0               # сколько уведомлений затронуто
