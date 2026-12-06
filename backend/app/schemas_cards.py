import uuid
from datetime import datetime
from enum import Enum

from pydantic import BaseModel, Field, field_validator


class Currency(str, Enum):
    USD = "USD"
    EUR = "EUR"


class CardIssueIn(BaseModel):
    """Тело POST /cards: форма выпуска (имя держателя и валюта)."""
    holder_name: str = Field(max_length=100)
    currency: Currency

    @field_validator("holder_name")
    @classmethod
    def check_holder(cls, v):
        v = v.strip()
        if not v:
            raise ValueError("Укажите имя держателя")
        return v


class RevealIn(BaseModel):
    password: str = Field(min_length=1, max_length=128)


class CardOut(BaseModel):
    """Карта без секретных данных: полного номера, срока и CVV здесь нет."""
    id: uuid.UUID
    holder_name: str | None
    currency: str
    status: str            # active / blocked / issuing / closed / expired / issue_failed
    last4: str
    balance: int           # в центах
    created_at: datetime


class CardEnvelope(BaseModel):
    card: CardOut


class CardListOut(BaseModel):
    cards: list[CardOut]


class CardSecrets(BaseModel):
    id: uuid.UUID
    number: str            # "4123 4567 8901 2345"
    holder_name: str
    expiry: str            # "MM/YY"
    cvv: str


class RevealOut(BaseModel):
    card: CardSecrets
