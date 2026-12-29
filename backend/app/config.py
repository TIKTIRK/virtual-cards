from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # значения читаются из файла .env (имена: DATABASE_URL, JWT_SECRET, ...)
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str                       # адрес PostgreSQL
    jwt_secret: str                         # секрет для подписи токена сессии
    access_token_minutes: int = 60          # сколько живёт сессия
    cors_origins: list[str] = ["http://localhost:5173"]   # адреса сайта, которым можно обращаться к API

    cookie_name: str = "session"            # имя куки с токеном
    cookie_secure: bool = False             # True: кука только по HTTPS (нужно на боевом стенде)
    cookie_samesite: Literal["lax", "strict", "none"] = "lax"  # none: сайт и API на разных доменах

    refresh_token_days: int = 7                 # сколько живёт refresh-токен
    refresh_cookie_name: str = "refresh_token"  # имя куки с refresh-токеном
    refresh_cookie_path: str = "/api/auth"      # куку получают только адреса /api/auth/...

    card_encryption_key: str            # ключ шифрования номеров карт, base64 от 32 байт
    card_cvv_secret: str                # секрет для вычисления CVV
    max_cards_per_user: int = 5         # сколько карт можно выпустить


# один общий объект настроек
settings = Settings()