"""Шифрование номера карты (AES-256-GCM) и вычисление CVV.

PAN хранится в БД только в зашифрованном виде (pan_encrypted).
CVV в БД НЕ хранится вообще: при показе он вычисляется заново из секрета и данных карты,
поэтому у одной и той же карты он всегда одинаковый.
"""
import base64
import hashlib
import hmac
import os
import uuid

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from app.config import settings


def _key() -> bytes:
    key = base64.urlsafe_b64decode(settings.card_encryption_key)
    if len(key) != 32:
        raise RuntimeError("CARD_ENCRYPTION_KEY должен быть 32 байта в base64")
    return key


def encrypt_pan(pan: str, card_id: uuid.UUID) -> bytes:
    nonce = os.urandom(12)
    ct = AESGCM(_key()).encrypt(nonce, pan.encode(), str(card_id).encode())
    return nonce + ct


def decrypt_pan(blob: bytes, card_id: uuid.UUID) -> str:
    nonce, ct = blob[:12], blob[12:]
    return AESGCM(_key()).decrypt(nonce, ct, str(card_id).encode()).decode()


def derive_cvv(pan: str, card_id: uuid.UUID) -> str:
    # HMAC: без секрета CVV из номера карты не восстановить
    digest = hmac.new(
        settings.card_cvv_secret.encode(),
        f"{card_id}:{pan}".encode(),
        hashlib.sha256,
    ).digest()
    return f"{int.from_bytes(digest[:4], 'big') % 1000:03d}"   # три цифры, с ведущими нулями
