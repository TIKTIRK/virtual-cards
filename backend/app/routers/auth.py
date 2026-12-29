from datetime import datetime, timezone

from fastapi import APIRouter, Cookie, Depends, Request, Response
from fastapi.responses import JSONResponse
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import settings
from app.db import get_db
from app.deps import get_current_user
from app.errors import api_error
from app.limiter import limiter
from app.models import User
from app.models_tokens import RefreshToken
from app.schemas import LoginIn, RegisterIn, UserEnvelope, UserOut, normalize_phone
from app.security import DUMMY_HASH, hash_password, verify_password
from app.tokens import (
    REFRESH_GRACE_SECONDS, clear_auth_cookies, delete_all_tokens, delete_token, hash_token,
    issue_refresh_token, purge_expired, set_access_cookie, set_auth_cookies,
)

router = APIRouter(prefix="/auth", tags=["auth"])


def _envelope(user: User) -> UserEnvelope:
    return UserEnvelope(user=UserOut.model_validate(user))


@router.post("/register", response_model=UserEnvelope, status_code=201)
def register(data: RegisterIn, response: Response, db: Session = Depends(get_db)):
    if data.email and db.scalar(select(User).where(func.lower(User.email) == data.email)):
        raise api_error(409, "EMAIL_TAKEN", "Этот email уже зарегистрирован")
    if data.phone and db.scalar(select(User).where(User.phone == data.phone)):
        raise api_error(409, "PHONE_TAKEN", "Этот телефон уже зарегистрирован")

    user = User(
        email=data.email,
        phone=data.phone,
        full_name=data.full_name,
        password_hash=hash_password(data.password),
        consent_pd_at=datetime.now(timezone.utc),
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:   # двое одновременно заняли один email/телефон
        db.rollback()
        raise api_error(409, "CONFLICT", "Пользователь с такими данными уже существует")
    db.refresh(user)

    raw_refresh = issue_refresh_token(db, user.id)     # после регистрации пользователь сразу вошёл
    db.commit()
    set_auth_cookies(response, user, raw_refresh)
    return _envelope(user)


def _find_user(db: Session, data: LoginIn) -> User | None:
    if data.email:
        return db.scalar(select(User).where(func.lower(User.email) == data.email.lower()))
    try:
        phone = normalize_phone(data.phone)
    except ValueError:
        return None
    return db.scalar(select(User).where(User.phone == phone))


@router.post("/login", response_model=UserEnvelope)
@limiter.limit("5/minute")   # защита от перебора пароля: 5 попыток в минуту с одного IP
def login(request: Request, response: Response, data: LoginIn, db: Session = Depends(get_db)):
    user = _find_user(db, data)
    # пароль проверяется всегда, даже если пользователя нет
    ok = verify_password(data.password, user.password_hash if user else DUMMY_HASH)
    if user is None or not ok:
        raise api_error(401, "INVALID_CREDENTIALS", "Неверная почта, телефон или пароль")

    purge_expired(db, user.id)    # чистим просроченные токены
    raw_refresh = issue_refresh_token(db, user.id)
    db.commit()
    set_auth_cookies(response, user, raw_refresh)
    return _envelope(user)


def _refresh_failed() -> JSONResponse:
    resp = JSONResponse(status_code=401, content={"detail": {
        "code": "INVALID_REFRESH", "message": "Сессия истекла, войдите снова", "fields": {},
    }})
    clear_auth_cookies(resp)
    return resp


@router.post("/refresh", response_model=UserEnvelope)
@limiter.limit("30/minute")
def refresh(
    request: Request,
    response: Response,
    refresh_token: str | None = Cookie(default=None, alias=settings.refresh_cookie_name),
    db: Session = Depends(get_db),
):
    """Обмен refresh-токена на новую пару кук (ротация)."""
    if not refresh_token:
        return _refresh_failed()

    # Блокируем строку: два одновременных запроса с одним токеном обработаются по очереди.
    row = db.scalar(
        select(RefreshToken)
        .where(RefreshToken.token_hash == hash_token(refresh_token))
        .with_for_update()
    )
    if row is None:                       # такого токена нет 
        return _refresh_failed()

    now = datetime.now(timezone.utc)
    user = db.get(User, row.user_id)
    if user is None:
        return _refresh_failed()

    if row.revoked_at is not None:
        # Токен уже заменили новым. Два случая:
        if (now - row.revoked_at).total_seconds() <= REFRESH_GRACE_SECONDS:
            # 1) Только что
            set_access_cookie(response, user)
            return _envelope(user)
        # 2) Давно
        delete_all_tokens(db, user.id)
        db.commit()
        return _refresh_failed()

    if row.expires_at <= now:             # срок refresh-токена вышел
        delete_token(db, refresh_token)
        db.commit()
        return _refresh_failed()

    # Старый токен помечаем заменённым, выдаём новый.
    row.revoked_at = now
    purge_expired(db, user.id)   # заодно убираем просроченные токены пользователя
    new_refresh = issue_refresh_token(db, user.id)
    db.commit()
    set_auth_cookies(response, user, new_refresh)
    return _envelope(user)


@router.post("/logout")
def logout(
    response: Response,
    refresh_token: str | None = Cookie(default=None, alias=settings.refresh_cookie_name),
    db: Session = Depends(get_db),
):
    """Выход: refresh-токен этой сессии удаляется из БД, куки очищаются."""
    if refresh_token:
        delete_token(db, refresh_token)
        db.commit()
    clear_auth_cookies(response)
    return {"ok": True}


@router.post("/logout-all")
def logout_all(
    response: Response,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Выход со всех устройств: удаляются все refresh-токены пользователя."""
    count = delete_all_tokens(db, user.id)
    db.commit()
    clear_auth_cookies(response)
    return {"ok": True, "count": count}


@router.get("/me", response_model=UserEnvelope)
def me(user: User = Depends(get_current_user)):
    # без валидной куки get_current_user вернёт 401
    return _envelope(user)
