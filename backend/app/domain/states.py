from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Protocol
from uuid import UUID

from app.db.models import AccountStatus, LotStatus, TransportStatus
from app.domain.errors import InvalidTransitionError


class LotState(Protocol):
    @property
    def status(self) -> LotStatus: ...

    def reserve(self) -> LotState: ...

    def complete(self) -> LotState: ...


@dataclass(frozen=True)
class AvailableLotState:
    @property
    def status(self) -> LotStatus:
        return LotStatus.DISPONIBLE

    def reserve(self) -> LotState:
        return ReservedLotState()

    def complete(self) -> LotState:
        raise InvalidTransitionError("Solo se puede completar un lote reservado.")


@dataclass(frozen=True)
class ReservedLotState:
    @property
    def status(self) -> LotStatus:
        return LotStatus.RESERVADO

    def reserve(self) -> LotState:
        raise InvalidTransitionError("El lote ya fue reservado.")

    def complete(self) -> LotState:
        return CompletedLotState()


@dataclass(frozen=True)
class CompletedLotState:
    @property
    def status(self) -> LotStatus:
        return LotStatus.COMPLETADO

    def reserve(self) -> LotState:
        raise InvalidTransitionError("El lote ya fue completado.")

    def complete(self) -> LotState:
        raise InvalidTransitionError("El lote ya fue completado.")


def lot_state_for(status: LotStatus) -> LotState:
    states: dict[LotStatus, LotState] = {
        LotStatus.DISPONIBLE: AvailableLotState(),
        LotStatus.RESERVADO: ReservedLotState(),
        LotStatus.COMPLETADO: CompletedLotState(),
    }
    return states[status]


@dataclass
class LotLifecycle:
    state: LotState

    @classmethod
    def from_status(cls, status: LotStatus) -> LotLifecycle:
        return cls(lot_state_for(status))

    @property
    def status(self) -> LotStatus:
        return self.state.status

    def reserve(self) -> None:
        self.state = self.state.reserve()

    def complete(self) -> None:
        self.state = self.state.complete()


class AccountState(Protocol):
    @property
    def status(self) -> AccountStatus: ...

    @property
    def rejection_reason(self) -> str | None: ...

    def approve(self) -> AccountState: ...

    def reject(self, reason: str) -> AccountState: ...


@dataclass(frozen=True)
class PendingAccountState:
    @property
    def status(self) -> AccountStatus:
        return AccountStatus.PENDIENTE

    @property
    def rejection_reason(self) -> None:
        return None

    def approve(self) -> AccountState:
        return ActiveAccountState()

    def reject(self, reason: str) -> AccountState:
        normalized_reason = reason.strip()
        if not normalized_reason:
            raise ValueError("El motivo de rechazo no puede estar vacío.")
        return RejectedAccountState(normalized_reason)


@dataclass(frozen=True)
class ActiveAccountState:
    @property
    def status(self) -> AccountStatus:
        return AccountStatus.ACTIVO

    @property
    def rejection_reason(self) -> None:
        return None

    def approve(self) -> AccountState:
        raise InvalidTransitionError("La cuenta ya fue procesada.")

    def reject(self, reason: str) -> AccountState:
        raise InvalidTransitionError("La cuenta ya fue procesada.")


@dataclass(frozen=True)
class RejectedAccountState:
    rejection_reason: str | None

    @property
    def status(self) -> AccountStatus:
        return AccountStatus.RECHAZADO

    def approve(self) -> AccountState:
        raise InvalidTransitionError("La cuenta ya fue procesada.")

    def reject(self, reason: str) -> AccountState:
        raise InvalidTransitionError("La cuenta ya fue procesada.")


def account_state_for(
    status: AccountStatus, rejection_reason: str | None = None
) -> AccountState:
    states: dict[AccountStatus, AccountState] = {
        AccountStatus.PENDIENTE: PendingAccountState(),
        AccountStatus.ACTIVO: ActiveAccountState(),
    }
    if status is AccountStatus.RECHAZADO:
        return RejectedAccountState(rejection_reason)
    return states[status]


@dataclass
class AccountLifecycle:
    state: AccountState

    @classmethod
    def from_values(
        cls, status: AccountStatus, rejection_reason: str | None = None
    ) -> AccountLifecycle:
        return cls(account_state_for(status, rejection_reason))

    @property
    def status(self) -> AccountStatus:
        return self.state.status

    @property
    def rejection_reason(self) -> str | None:
        return self.state.rejection_reason

    def approve(self) -> None:
        self.state = self.state.approve()

    def reject(self, reason: str) -> None:
        self.state = self.state.reject(reason)


class TransportState(Protocol):
    @property
    def status(self) -> TransportStatus: ...

    def assign(self, driver_id: UUID, assigned_at: datetime) -> TransportState: ...

    def pick_up(self, picked_up_at: datetime) -> TransportState: ...

    def deliver(self, delivered_at: datetime) -> TransportState: ...

    def revert_delivery(self) -> TransportState: ...


@dataclass(frozen=True)
class AvailableTransportState:
    @property
    def status(self) -> TransportStatus:
        return TransportStatus.DISPONIBLE

    def assign(self, driver_id: UUID, assigned_at: datetime) -> TransportState:
        return AssignedTransportState(driver_id, assigned_at)

    def pick_up(self, picked_up_at: datetime) -> TransportState:
        raise InvalidTransitionError(
            "La solicitud debe estar asignada antes de marcarla como recogida."
        )

    def deliver(self, delivered_at: datetime) -> TransportState:
        raise InvalidTransitionError(
            "La solicitud debe estar recogida antes de marcarla como entregada."
        )

    def revert_delivery(self) -> TransportState:
        raise InvalidTransitionError(
            "Solo se puede corregir una entrega previamente registrada."
        )


@dataclass(frozen=True)
class AssignedTransportState:
    driver_id: UUID
    assigned_at: datetime

    @property
    def status(self) -> TransportStatus:
        return TransportStatus.ASIGNADA

    def assign(self, driver_id: UUID, assigned_at: datetime) -> TransportState:
        raise InvalidTransitionError("La solicitud ya fue asignada.")

    def pick_up(self, picked_up_at: datetime) -> TransportState:
        return PickedUpTransportState(self.driver_id, self.assigned_at, picked_up_at)

    def deliver(self, delivered_at: datetime) -> TransportState:
        raise InvalidTransitionError(
            "La solicitud debe estar recogida antes de marcarla como entregada."
        )

    def revert_delivery(self) -> TransportState:
        raise InvalidTransitionError(
            "Solo se puede corregir una entrega previamente registrada."
        )


@dataclass(frozen=True)
class PickedUpTransportState:
    driver_id: UUID
    assigned_at: datetime
    picked_up_at: datetime

    @property
    def status(self) -> TransportStatus:
        return TransportStatus.RECOGIDA

    def assign(self, driver_id: UUID, assigned_at: datetime) -> TransportState:
        raise InvalidTransitionError("La solicitud ya fue asignada.")

    def pick_up(self, picked_up_at: datetime) -> TransportState:
        raise InvalidTransitionError("La solicitud ya fue recogida.")

    def deliver(self, delivered_at: datetime) -> TransportState:
        return DeliveredTransportState(
            self.driver_id, self.assigned_at, self.picked_up_at, delivered_at
        )

    def revert_delivery(self) -> TransportState:
        raise InvalidTransitionError(
            "Solo se puede corregir una entrega previamente registrada."
        )


@dataclass(frozen=True)
class DeliveredTransportState:
    driver_id: UUID
    assigned_at: datetime
    picked_up_at: datetime
    delivered_at: datetime

    @property
    def status(self) -> TransportStatus:
        return TransportStatus.ENTREGADA

    def assign(self, driver_id: UUID, assigned_at: datetime) -> TransportState:
        raise InvalidTransitionError("La solicitud ya fue entregada.")

    def pick_up(self, picked_up_at: datetime) -> TransportState:
        raise InvalidTransitionError("La solicitud ya fue entregada.")

    def deliver(self, delivered_at: datetime) -> TransportState:
        raise InvalidTransitionError("La solicitud ya fue entregada.")

    def revert_delivery(self) -> TransportState:
        return PickedUpTransportState(
            self.driver_id, self.assigned_at, self.picked_up_at
        )


def transport_state_for(
    status: TransportStatus,
    driver_id: UUID | None,
    assigned_at: datetime | None,
    picked_up_at: datetime | None = None,
    delivered_at: datetime | None = None,
) -> TransportState:
    if status is TransportStatus.DISPONIBLE:
        if any(
            value is not None
            for value in (driver_id, assigned_at, picked_up_at, delivered_at)
        ):
            raise InvalidTransitionError(
                "Una solicitud disponible no puede tener una asignación."
            )
        return AvailableTransportState()
    if driver_id is None or assigned_at is None:
        raise InvalidTransitionError(
            "Una solicitud asignada debe tener voluntario y fecha de asignación."
        )
    if status is TransportStatus.ASIGNADA:
        if picked_up_at is not None or delivered_at is not None:
            raise InvalidTransitionError(
                "Una solicitud asignada no puede tener fechas de recojo o entrega."
            )
        return AssignedTransportState(driver_id, assigned_at)
    if picked_up_at is None:
        raise InvalidTransitionError(
            "Una solicitud recogida o entregada debe tener fecha de recojo."
        )
    if status is TransportStatus.RECOGIDA:
        if delivered_at is not None:
            raise InvalidTransitionError(
                "Una solicitud recogida no puede tener fecha de entrega."
            )
        return PickedUpTransportState(driver_id, assigned_at, picked_up_at)
    if delivered_at is None:
        raise InvalidTransitionError(
            "Una solicitud entregada debe tener fecha de entrega."
        )
    return DeliveredTransportState(
        driver_id, assigned_at, picked_up_at, delivered_at
    )


@dataclass
class TransportLifecycle:
    state: TransportState

    @classmethod
    def from_values(
        cls,
        status: TransportStatus,
        driver_id: UUID | None,
        assigned_at: datetime | None,
        picked_up_at: datetime | None = None,
        delivered_at: datetime | None = None,
    ) -> TransportLifecycle:
        return cls(
            transport_state_for(
                status, driver_id, assigned_at, picked_up_at, delivered_at
            )
        )

    @property
    def status(self) -> TransportStatus:
        return self.state.status

    @property
    def driver_id(self) -> UUID | None:
        return getattr(self.state, "driver_id", None)

    @property
    def assigned_at(self) -> datetime | None:
        return getattr(self.state, "assigned_at", None)

    @property
    def picked_up_at(self) -> datetime | None:
        return getattr(self.state, "picked_up_at", None)

    @property
    def delivered_at(self) -> datetime | None:
        return getattr(self.state, "delivered_at", None)

    def assign(self, driver_id: UUID) -> None:
        self.state = self.state.assign(driver_id, datetime.now(timezone.utc))

    def pick_up(self) -> None:
        self.state = self.state.pick_up(datetime.now(timezone.utc))

    def deliver(self) -> None:
        self.state = self.state.deliver(datetime.now(timezone.utc))

    def revert_delivery(self) -> None:
        self.state = self.state.revert_delivery()
