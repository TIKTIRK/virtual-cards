import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user
from app.errors import api_error
from app.models import User
from app.models_notifications import Notification
from app.notifications import level_for
from app.schemas_notifications import (
    NotificationEnvelope, NotificationListOut, NotificationOut, OkOut, UnreadCountOut,
)

router = APIRouter(prefix="/notifications", tags=["notifications"])


def _to_out(n: Notification) -> NotificationOut:
    return NotificationOut(
        id=n.id,
        type=n.type,
        level=level_for(n.type),
        title=n.title,
        body=n.body,
        card_id=n.card_id,
        transaction_id=n.transaction_id,
        is_read=n.is_read,
        created_at=n.created_at,
    )


def _unread_count(db: Session, user: User) -> int:
    return db.scalar(
        select(func.count()).select_from(Notification)
        .where(Notification.user_id == user.id, Notification.is_read.is_(False))
    )


@router.get("", response_model=NotificationListOut)
def list_notifications(
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    unread_only: bool = Query(False),  # ?unread_only=true - только непрочитанные
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conditions = [Notification.user_id == user.id]  # только свои уведомления
    if unread_only:
        conditions.append(Notification.is_read.is_(False))
    total = db.scalar(select(func.count()).select_from(Notification).where(*conditions))
    rows = db.scalars(
        select(Notification).where(*conditions)
        .order_by(Notification.created_at.desc(), Notification.id.desc())
        .limit(limit).offset(offset)
    ).all()
    return NotificationListOut(
        notifications=[_to_out(n) for n in rows],
        total=total,
        unread_count=_unread_count(db, user),
    )


@router.get("/unread-count", response_model=UnreadCountOut)
def unread_count(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return UnreadCountOut(count=_unread_count(db, user))


@router.post("/read-all", response_model=OkOut)
def mark_all_read(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    result = db.execute(
        update(Notification)
        .where(Notification.user_id == user.id, Notification.is_read.is_(False))
        .values(is_read=True)
    )
    db.commit()
    return OkOut(count=result.rowcount)


@router.post("/{notification_id}/read", response_model=NotificationEnvelope)
def mark_read(
    notification_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notification = db.scalar(select(Notification).where(
        Notification.id == notification_id, Notification.user_id == user.id))
    if notification is None:
        raise api_error(404, "NOTIFICATION_NOT_FOUND", "Уведомление не найдено")
    notification.is_read = True
    db.commit()
    db.refresh(notification)
    return NotificationEnvelope(notification=_to_out(notification))


@router.delete("", response_model=OkOut)
def clear_notifications(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    result = db.execute(delete(Notification).where(Notification.user_id == user.id))
    db.commit()
    return OkOut(count=result.rowcount)
