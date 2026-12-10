"""Модель таблицы transactions"""
import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import BigInteger, DateTime, ForeignKey, Numeric, String, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class Transaction(Base):
    __tablename__ = "transactions"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"))
    card_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("cards.id"))
    type: Mapped[str] = mapped_column(String(12))        # TOPUP / PAYMENT / REFUND ...
    status: Mapped[str] = mapped_column(String(10))      # COMPLETED / DECLINED ...
    amount: Mapped[int] = mapped_column(BigInteger)      # в центах, всегда больше 0
    currency: Mapped[str] = mapped_column(String(3))
    fee: Mapped[int] = mapped_column(BigInteger, default=0)
    merchant_name: Mapped[str | None] = mapped_column(String(255))   # кому платили
    exchange_rate: Mapped[Decimal | None] = mapped_column(Numeric(18, 8))
    decline_code: Mapped[str | None] = mapped_column(String(30))     # причина отказа
    parent_transaction_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("transactions.id")
    )
    balance_after: Mapped[int | None] = mapped_column(BigInteger)    # баланс карты после операции
    idempotency_key: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
