from __future__ import annotations

from typing import Protocol
from uuid import UUID

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.db.models import (
    AccountStatus,
    Lot,
    LotStatus,
    Reservation,
    TransportRequest,
    TransportStatus,
    User,
    UserRole,
)


class UserRepository(Protocol):
    def add(self, user: User) -> None: ...

    def get(self, user_id: UUID, *, for_update: bool = False) -> User | None: ...

    def get_by_email(self, email: str) -> User | None: ...

    def lock_admin_bootstrap(self) -> None: ...

    def has_role(self, role: UserRole) -> bool: ...

    def list_by_status(self, status: AccountStatus) -> list[User]: ...


class SqlAlchemyUserRepository:
    _ADMIN_BOOTSTRAP_LOCK_ID = 0x524553434154

    def __init__(self, session: Session) -> None:
        self._session = session

    def add(self, user: User) -> None:
        self._session.add(user)

    def get(self, user_id: UUID, *, for_update: bool = False) -> User | None:
        statement = select(User).where(User.id == user_id)
        if for_update:
            statement = statement.with_for_update()
        return self._session.scalar(statement)

    def get_by_email(self, email: str) -> User | None:
        statement = select(User).where(User.email == email)
        return self._session.scalar(statement)

    def lock_admin_bootstrap(self) -> None:
        if (
            self._session.bind is not None
            and self._session.bind.dialect.name == "postgresql"
        ):
            self._session.execute(
                text("SELECT pg_advisory_xact_lock(:lock_id)"),
                {"lock_id": self._ADMIN_BOOTSTRAP_LOCK_ID},
            )

    def has_role(self, role: UserRole) -> bool:
        statement = select(User.id).where(User.role == role).limit(1)
        return self._session.scalar(statement) is not None

    def list_by_status(self, status: AccountStatus) -> list[User]:
        statement = (
            select(User)
            .where(User.account_status == status)
            .order_by(User.created_at.asc())
        )
        return list(self._session.scalars(statement))


class LotRepository(Protocol):
    def add(self, lot: Lot) -> None: ...

    def delete(self, lot: Lot) -> None: ...

    def get(self, lot_id: UUID, *, for_update: bool = False) -> Lot | None: ...

    def list_by_donor(self, donor_id: UUID) -> list[Lot]: ...

    def list_completed_with_receipts(self) -> list[Lot]: ...

    def list(self, status: LotStatus | None = None) -> list[Lot]: ...


class ReservationRepository(Protocol):
    def add(self, reservation: Reservation) -> None: ...

    def get_by_lot(
        self, lot_id: UUID, *, for_update: bool = False
    ) -> Reservation | None: ...

    def list_lots_by_comedor(
        self, comedor_id: UUID
    ) -> list[tuple[Lot, TransportStatus | None]]: ...


class TransportRepository(Protocol):
    def add(self, request: TransportRequest) -> None: ...

    def get(
        self, request_id: UUID, *, for_update: bool = False
    ) -> TransportRequest | None: ...

    def get_by_reservation(
        self, reservation_id: UUID, *, for_update: bool = False
    ) -> TransportRequest | None: ...

    def list(
        self, status: TransportStatus | None = None
    ) -> list[tuple[TransportRequest, Lot]]: ...


class SqlAlchemyLotRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def add(self, lot: Lot) -> None:
        self._session.add(lot)

    def delete(self, lot: Lot) -> None:
        self._session.delete(lot)

    def get(self, lot_id: UUID, *, for_update: bool = False) -> Lot | None:
        statement = select(Lot).where(Lot.id == lot_id)
        if for_update:
            statement = statement.with_for_update()
        return self._session.scalar(statement)

    def list_by_donor(self, donor_id: UUID) -> list[Lot]:
        statement = (
            select(Lot)
            .where(Lot.donor_id == donor_id)
            .order_by(Lot.created_at.desc())
        )
        return list(self._session.scalars(statement))

    def list(self, status: LotStatus | None = None) -> list[Lot]:
        statement = select(Lot).order_by(Lot.created_at.desc())
        if status is not None:
            statement = statement.where(Lot.status == status)
        return list(self._session.scalars(statement))

    def list_completed_with_receipts(self) -> list[Lot]:
        statement = (
            select(Lot)
            .where(
                Lot.status == LotStatus.COMPLETADO,
                Lot.received_weight_kg.is_not(None),
                Lot.confirmed_at.is_not(None),
            )
            .order_by(Lot.created_at.asc())
        )
        return list(self._session.scalars(statement))


class SqlAlchemyReservationRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def add(self, reservation: Reservation) -> None:
        self._session.add(reservation)

    def get_by_lot(
        self, lot_id: UUID, *, for_update: bool = False
    ) -> Reservation | None:
        statement = select(Reservation).where(Reservation.lot_id == lot_id)
        if for_update:
            statement = statement.with_for_update()
        return self._session.scalar(statement)

    def list_lots_by_comedor(
        self, comedor_id: UUID
    ) -> list[tuple[Lot, TransportStatus | None]]:
        statement = (
            select(Lot, TransportRequest.status)
            .join(Reservation, Reservation.lot_id == Lot.id)
            .outerjoin(
                TransportRequest,
                TransportRequest.reservation_id == Reservation.id,
            )
            .where(Reservation.comedor_id == comedor_id)
            .order_by(Reservation.created_at.desc())
        )
        return [
            (lot, transport_status)
            for lot, transport_status in self._session.execute(statement)
        ]


class SqlAlchemyTransportRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def add(self, request: TransportRequest) -> None:
        self._session.add(request)

    def get(
        self, request_id: UUID, *, for_update: bool = False
    ) -> TransportRequest | None:
        statement = select(TransportRequest).where(
            TransportRequest.id == request_id
        )
        if for_update:
            statement = statement.with_for_update()
        return self._session.scalar(statement)

    def get_by_reservation(
        self, reservation_id: UUID, *, for_update: bool = False
    ) -> TransportRequest | None:
        statement = select(TransportRequest).where(
            TransportRequest.reservation_id == reservation_id
        )
        if for_update:
            statement = statement.with_for_update()
        return self._session.scalar(statement)

    def list(
        self, status: TransportStatus | None = None
    ) -> list[tuple[TransportRequest, Lot]]:
        statement = (
            select(TransportRequest, Lot)
            .join(Lot, Lot.id == TransportRequest.lot_id)
            .order_by(TransportRequest.created_at.desc())
        )
        if status is not None:
            statement = statement.where(TransportRequest.status == status)
        return [
            (request, lot)
            for request, lot in self._session.execute(statement)
        ]
