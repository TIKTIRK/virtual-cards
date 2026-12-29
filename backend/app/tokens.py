"""Refresh-токены и куки сессии."""
import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import Response
from sqlalchemy import delete
from sqlalchemy.orm import Session

from app.config import settings
from app.models import User
from app.models_tokens import RefreshToken
from app.security import create_access_token

REFRESH_GRACE_SECONDS = 10


def hash_token(raw: str) -> str:
    """SHA-256 в виде 64 hex-символов"""
    return hashlib.sha256(raw.encode()).hexdigest()


def issue_refresh_token(db: Session, user_id: uuid.UUID) -> str:
    """Создаёт строку в refresh_tokens и возвращает сам токен (его знает только клиент)"""
    raw = secrets.token_urlsafe(48)
    db.add(RefreshToken(
        user_id=user_id,
        token_hash=hash_token(raw),
        expires_at=datetime.now(timezone.utc) + timedelta(days=settings.refresh_token_days),
    ))
    return raw


def purge_expired(db: Session, user_id: uuid.UUID) -> None:
    """Убирает у пользователя просроченные токены, чтобы таблица не росла"""
    db.execute(delete(RefreshToken).where(
        RefreshToken.user_id == user_id,
        RefreshToken.expires_at < datetime.now(timezone.utc),
    ))


def delete_token(db: Session, raw: str) -> None:
    db.execute(delete(RefreshToken).where(RefreshToken.token_hash == hash_token(raw)))


def delete_all_tokens(db: Session, user_id: uuid.UUID) -> int:
    result = db.execute(delete(RefreshToken).where(RefreshToken.user_id == user_id))
    return result.rowcount


def set_access_cookie(response: Response, user: User) -> None:
    response.set_cookie(
        key=settings.cookie_name,
        value=create_access_token(user.id, user.role),
        max_age=settings.access_token_minutes * 60,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        path="/",
    )


def set_refresh_cookie(response: Response, raw_refresh: str) -> None:
    response.set_cookie(
        key=settings.refresh_cookie_name,
        value=raw_refresh,
        max_age=settings.refresh_token_days * 86400,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        path=settings.refresh_cookie_path,   # браузер шлёт эту куку только на адреса /api/auth/...
    )


def set_auth_cookies(response: Response, user: User, raw_refresh: str) -> None:
    set_access_cookie(response, user)
    set_refresh_cookie(response, raw_refresh)


def clear_auth_cookies(response: Response) -> None:
    # параметры path/secure/samesite должны совпадать с теми, с которыми кука ставилась
    response.delete_cookie(
        key=settings.cookie_name, path="/",
        secure=settings.cookie_secure, httponly=True, samesite=settings.cookie_samesite,
    )
    response.delete_cookie(
        key=settings.refresh_cookie_name, path=settings.refresh_cookie_path,
        secure=settings.cookie_secure, httponly=True, samesite=settings.cookie_samesite,
    )
