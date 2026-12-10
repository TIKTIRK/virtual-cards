"""Заглушка платёжного провайдера.

Остальной код работает только с интерфейсом PaymentProvider. Когда появится
реальный эмитент, нужно написать новый класс с тем же методом и подставить его
в get_provider().
"""
import secrets
from dataclasses import dataclass
from datetime import date
from typing import Protocol


@dataclass
class IssuedCard:
    number: str          # 16 цифр без пробелов
    expiry_month: int
    expiry_year: int     # четыре цифры


class PaymentProvider(Protocol):
    def issue_card(self, holder_name: str, currency: str) -> IssuedCard: ...


def _luhn_check_digit(partial: str) -> str:
    """Контрольная цифра по алгоритму Луна: номер проходит стандартную проверку."""
    total = 0
    for i, ch in enumerate(reversed(partial)):
        d = int(ch)
        if i % 2 == 0:               # каждую вторую цифру справа удваиваем
            d *= 2
            if d > 9:
                d -= 9
        total += d
    return str((10 - total % 10) % 10)


class MockProvider:
    def issue_card(self, holder_name: str, currency: str) -> IssuedCard:
        # начинается с 4, как у Visa; остальные 14 цифр случайные
        partial = "4" + "".join(str(secrets.randbelow(10)) for _ in range(14))
        number = partial + _luhn_check_digit(partial)
        today = date.today()
        return IssuedCard(number=number, expiry_month=today.month, expiry_year=today.year + 4)


_provider = MockProvider()


def get_provider() -> PaymentProvider:
    return _provider
