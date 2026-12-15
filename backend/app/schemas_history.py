"""Ответ GET /cards/{id}/history"""
import uuid
from datetime import datetime

from pydantic import BaseModel

# Понятные причины отказа
DECLINE_TEXT = {
    "INSUFFICIENT_FUNDS": "Недостаточно средств на карте",
    "CARD_BLOCKED": "Карта заблокирована",
}


class TransactionOut(BaseModel):
    id: uuid.UUID
    type: str                        # TOPUP / PAYMENT
    status: str                      # COMPLETED / DECLINED ...
    amount: int                      # в центах, всегда больше 0
    currency: str
    merchant_name: str | None        # название магазина (у пополнения пусто)
    balance_after: int | None        # баланс карты после операции, в центах
    decline_code: str | None         # код причины отказа
    decline_message: str | None      # причина отказа словами
    created_at: datetime


class HistoryOut(BaseModel):
    transactions: list[TransactionOut]
    total: int                       # сколько всего операций подходит под фильтр
    limit: int
    offset: int
