"""Тела запросов пополнения и оплаты"""
from decimal import Decimal

from pydantic import BaseModel, Field, field_validator

MAX_AMOUNT = Decimal("99999999")


def _check_amount(v: Decimal) -> Decimal:
    # больше нуля, не больше максимума, не больше двух знаков после запятой
    if v <= 0 or v > MAX_AMOUNT or v.as_tuple().exponent < -2:
        raise ValueError("Укажите корректную сумму")
    return v


def to_cents(amount: Decimal) -> int:
    """25 -> 2500, 10.5 -> 1050. Знаков после запятой не больше двух, поэтому без потерь."""
    return int(amount * 100)


class TopUpIn(BaseModel):
    amount: Decimal # в валюте карты, в обычных единицах (доллары, евро)

    @field_validator("amount")
    @classmethod
    def check_amount(cls, v):
        return _check_amount(v)


class PayIn(BaseModel):
    amount: Decimal
    recipient: str = Field(max_length=100) # название магазина или услуги

    @field_validator("amount")
    @classmethod
    def check_amount(cls, v):
        return _check_amount(v)

    @field_validator("recipient")
    @classmethod
    def check_recipient(cls, v):
        v = v.strip()
        if not v:
            raise ValueError("Укажите получателя платежа")
        return v
