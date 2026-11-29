from fastapi import Request
from sqlalchemy.orm import Session

from app.models_cards import AuditLog


def write_audit(
    db: Session,
    request: Request,
    user_id,
    action: str,
    entity_type: str | None = None,
    entity_id=None,
    details: dict | None = None,
) -> None:
    """Добавляет запись в журнал. Сохранение (commit) делает вызывающий код,
    чтобы запись попала в БД в одной транзакции с самим действием."""
    db.add(AuditLog(
        user_id=user_id,
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id) if entity_id else None,
        ip=request.client.host if request.client else None,
        details=details,
    ))
