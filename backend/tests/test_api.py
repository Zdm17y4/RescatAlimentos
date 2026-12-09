from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

from fastapi.testclient import TestClient

from app.api.dependencies import AuthenticatedActor, get_current_actor
from app.db.models import AccountStatus, Lot, LotStatus, User, UserRole


def create_lot(client: TestClient) -> str:
    response = client.post(
        "/api/v1/lotes",
        json={
            "category": "Frescos",
            "description": "Verduras de estación",
            "weight_kg": "12.50",
            "expires_at": (datetime.now(timezone.utc) + timedelta(hours=12)).isoformat(),
            "requires_cold_chain": False,
            "pickup_address": "Mercado Central, Lima",
        },
    )
    assert response.status_code == 201
    return response.json()["id"]


def test_lot_creation_listing_and_detail(client: TestClient, use_actor) -> None:
    use_actor(UserRole.DONANTE)
    lot_id = create_lot(client)

    use_actor(UserRole.COMEDOR)
    listing = client.get("/api/v1/lotes")
    detail = client.get(f"/api/v1/lotes/{lot_id}")

    assert listing.status_code == 200
    assert listing.json()[0]["id"] == lot_id
    assert detail.status_code == 200
    assert detail.json()["status"] == "DISPONIBLE"


def test_reservation_and_transport_are_created_together(
    client: TestClient, use_actor
) -> None:
    use_actor(UserRole.DONANTE)
    lot_id = create_lot(client)
    comedor_id = use_actor(UserRole.COMEDOR)

    response = client.post(
        f"/api/v1/lotes/{lot_id}/reservas",
        json={
            "request_transport": True,
            "delivery_address": "Comedor de prueba, Lima",
        },
    )

    assert response.status_code == 201
    assert response.json()["comedor_id"] == str(comedor_id)
    assert response.json()["transport_request_id"]

    use_actor(UserRole.DRIVER)
    requests = client.get("/api/v1/transporte/solicitudes")
    assert requests.status_code == 200
    assert len(requests.json()) == 1
    assert requests.json()[0]["pickup_address"] == "Mercado Central, Lima"
    assert requests.json()[0]["delivery_address"] == "Comedor de prueba, Lima"


def test_lot_cannot_be_reserved_twice(client: TestClient, use_actor) -> None:
    use_actor(UserRole.DONANTE)
    lot_id = create_lot(client)
    use_actor(UserRole.COMEDOR)
    payload = {"request_transport": False}

    first = client.post(f"/api/v1/lotes/{lot_id}/reservas", json=payload)
    second = client.post(f"/api/v1/lotes/{lot_id}/reservas", json=payload)

    assert first.status_code == 201
    assert second.status_code == 409


def test_donor_can_delete_own_available_lot_for_all_roles(
    client: TestClient, use_actor
) -> None:
    use_actor(UserRole.DONANTE)
    lot_id = create_lot(client)
    assert client.get("/api/v1/lotes/mis-publicaciones").json()[0]["id"] == lot_id

    use_actor(UserRole.COMEDOR)
    assert client.get("/api/v1/lotes").json()[0]["id"] == lot_id
    use_actor(UserRole.DRIVER)
    assert client.get("/api/v1/transporte/solicitudes").json() == []

    use_actor(UserRole.DONANTE)
    deleted = client.delete(f"/api/v1/lotes/{lot_id}")
    assert deleted.status_code == 204

    use_actor(UserRole.COMEDOR)
    assert client.get("/api/v1/lotes").json() == []
    use_actor(UserRole.DRIVER)
    assert client.get("/api/v1/transporte/solicitudes").json() == []


def test_donor_cannot_delete_another_donors_lot(
    client: TestClient, use_actor
) -> None:
    use_actor(UserRole.DONANTE)
    lot_id = create_lot(client)

    other_donor_id = uuid4()
    with client.app.state.session_factory() as session:
        session.add(
            User(
                id=other_donor_id,
                email="otro-donante@example.test",
                password_hash="test-hash",
                role=UserRole.DONANTE,
                account_status=AccountStatus.ACTIVO,
            )
        )
        session.commit()

    client.actors["current"] = AuthenticatedActor(
        user_id=other_donor_id, role=UserRole.DONANTE
    )
    response = client.delete(f"/api/v1/lotes/{lot_id}")

    assert response.status_code == 403
    assert client.get("/api/v1/lotes/mis-publicaciones").json() == []
    with client.app.state.session_factory() as session:
        assert session.get(Lot, UUID(lot_id)) is not None


def test_donor_cannot_delete_reserved_or_completed_lots(
    client: TestClient, use_actor
) -> None:
    use_actor(UserRole.DONANTE)
    reserved_lot_id = create_lot(client)
    completed_lot_id = create_lot(client)
    with client.app.state.session_factory() as session:
        session.get(Lot, UUID(reserved_lot_id)).status = LotStatus.RESERVADO
        session.get(Lot, UUID(completed_lot_id)).status = LotStatus.COMPLETADO
        session.commit()

    reserved = client.delete(f"/api/v1/lotes/{reserved_lot_id}")
    completed = client.delete(f"/api/v1/lotes/{completed_lot_id}")

    assert reserved.status_code == 409
    assert completed.status_code == 409
    with client.app.state.session_factory() as session:
        assert session.get(Lot, UUID(reserved_lot_id)) is not None
        assert session.get(Lot, UUID(completed_lot_id)) is not None


def test_available_lot_listing_hides_reserved_lots(
    client: TestClient, use_actor
) -> None:
    use_actor(UserRole.DONANTE)
    lot_id = create_lot(client)
    use_actor(UserRole.COMEDOR)
    client.post(
        f"/api/v1/lotes/{lot_id}/reservas",
        json={"request_transport": False},
    )

    available = client.get("/api/v1/lotes")
    reserved = client.get("/api/v1/lotes?estado=RESERVADO")

    assert available.status_code == 200
    assert available.json() == []
    assert reserved.status_code == 200
    assert reserved.json()[0]["status"] == "RESERVADO"


def test_comedor_reservations_only_include_its_own_lots(
    client: TestClient, use_actor
) -> None:
    use_actor(UserRole.DONANTE)
    own_lot_id = create_lot(client)
    other_lot_id = create_lot(client)
    comedor_id = use_actor(UserRole.COMEDOR)
    client.post(
        f"/api/v1/lotes/{own_lot_id}/reservas",
        json={"request_transport": True, "delivery_address": "Comedor propio"},
    )

    other_comedor_id = uuid4()
    with client.app.state.session_factory() as session:
        session.add(
            User(
                id=other_comedor_id,
                email="otro-comedor@example.test",
                password_hash="test-hash",
                role=UserRole.COMEDOR,
                account_status=AccountStatus.ACTIVO,
            )
        )
        session.commit()

    client.actors["current"] = AuthenticatedActor(
        user_id=other_comedor_id, role=UserRole.COMEDOR
    )
    other_reservation = client.post(
        f"/api/v1/lotes/{other_lot_id}/reservas",
        json={"request_transport": False},
    )
    assert other_reservation.status_code == 201

    client.actors["current"] = AuthenticatedActor(
        user_id=comedor_id, role=UserRole.COMEDOR
    )
    response = client.get("/api/v1/lotes/mis-reservas")

    assert response.status_code == 200
    assert len(response.json()) == 1
    assert response.json()[0]["lote"]["id"] == own_lot_id
    assert response.json()[0]["transport_status"] == "DISPONIBLE"


def test_transport_request_can_be_assigned_only_once(
    client: TestClient, use_actor
) -> None:
    use_actor(UserRole.DONANTE)
    lot_id = create_lot(client)
    use_actor(UserRole.COMEDOR)
    reservation = client.post(
        f"/api/v1/lotes/{lot_id}/reservas",
        json={
            "request_transport": True,
            "delivery_address": "Comedor de prueba, Lima",
        },
    ).json()
    request_id = reservation["transport_request_id"]

    use_actor(UserRole.DRIVER)
    first = client.post(
        f"/api/v1/transporte/solicitudes/{request_id}/aceptacion"
    )
    second = client.post(
        f"/api/v1/transporte/solicitudes/{request_id}/aceptacion"
    )

    assert first.status_code == 200
    assert first.json()["status"] == "ASIGNADA"
    assert first.json()["driver_id"] == str(client.user_ids[UserRole.DRIVER])
    assert second.status_code == 409


def test_reservation_and_transport_routes_require_their_role(
    client: TestClient, use_actor
) -> None:
    use_actor(UserRole.DONANTE)
    lot_id = create_lot(client)

    use_actor(UserRole.DONANTE)
    unauthorized_reservation = client.post(
        f"/api/v1/lotes/{lot_id}/reservas",
        json={"request_transport": False},
    )
    assert unauthorized_reservation.status_code == 403

    use_actor(UserRole.COMEDOR)
    reservation = client.post(
        f"/api/v1/lotes/{lot_id}/reservas",
        json={
            "request_transport": True,
            "delivery_address": "Comedor de prueba, Lima",
        },
    )
    request_id = reservation.json()["transport_request_id"]

    unauthorized_listing = client.get("/api/v1/transporte/solicitudes")
    unauthorized_acceptance = client.post(
        f"/api/v1/transporte/solicitudes/{request_id}/aceptacion"
    )

    assert reservation.status_code == 201
    assert unauthorized_listing.status_code == 403
    assert unauthorized_acceptance.status_code == 403


def test_roles_are_enforced(client: TestClient, use_actor) -> None:
    use_actor(UserRole.COMEDOR)
    response = client.post(
        "/api/v1/lotes",
        json={
            "category": "Frescos",
            "description": "Verduras",
            "weight_kg": "1",
            "expires_at": (datetime.now(timezone.utc) + timedelta(hours=12)).isoformat(),
            "pickup_address": "Mercado Central, Lima",
        },
    )

    assert response.status_code == 403


def test_transport_requires_delivery_address(client: TestClient, use_actor) -> None:
    use_actor(UserRole.DONANTE)
    lot_id = create_lot(client)
    use_actor(UserRole.COMEDOR)

    response = client.post(
        f"/api/v1/lotes/{lot_id}/reservas",
        json={"request_transport": True},
    )

    assert response.status_code == 422


def test_missing_lot_returns_not_found(client: TestClient, use_actor) -> None:
    use_actor(UserRole.COMEDOR)
    response = client.get(f"/api/v1/lotes/{uuid4()}")

    assert response.status_code == 404


def test_missing_transport_request_returns_not_found(
    client: TestClient, use_actor
) -> None:
    use_actor(UserRole.DRIVER)

    response = client.post(
        f"/api/v1/transporte/solicitudes/{uuid4()}/recoger"
    )

    assert response.status_code == 404


def test_transport_and_receipt_follow_sequential_lifecycle(
    client: TestClient, use_actor
) -> None:
    use_actor(UserRole.DONANTE)
    lot_id = create_lot(client)
    comedor_id = use_actor(UserRole.COMEDOR)
    reservation = client.post(
        f"/api/v1/lotes/{lot_id}/reservas",
        json={
            "request_transport": True,
            "delivery_address": "Comedor de prueba, Lima",
        },
    ).json()
    request_id = reservation["transport_request_id"]

    client.actors["current"] = AuthenticatedActor(
        user_id=uuid4(), role=UserRole.COMEDOR
    )
    unauthorized_comedor = client.post(
        f"/api/v1/lotes/{lot_id}/confirmar-recepcion",
        json={"received_weight_kg": "11.5"},
    )
    assert unauthorized_comedor.status_code == 403

    driver_id = use_actor(UserRole.DRIVER)
    request_url = f"/api/v1/transporte/solicitudes/{request_id}"
    unavailable_pickup = client.post(f"{request_url}/recoger")
    assert unavailable_pickup.status_code == 409

    client.actors["current"] = AuthenticatedActor(
        user_id=comedor_id, role=UserRole.COMEDOR
    )
    wrong_role = client.post(f"{request_url}/recoger")
    assert wrong_role.status_code == 403

    use_actor(UserRole.DRIVER)
    assigned = client.post(f"{request_url}/aceptacion")
    assert assigned.status_code == 200
    assert assigned.json()["status"] == "ASIGNADA"

    delivered_too_early = client.post(f"{request_url}/entregar")
    assert delivered_too_early.status_code == 409

    client.actors["current"] = AuthenticatedActor(
        user_id=uuid4(), role=UserRole.DRIVER
    )
    unauthorized_driver = client.post(f"{request_url}/recoger")
    assert unauthorized_driver.status_code == 403

    client.actors["current"] = AuthenticatedActor(
        user_id=driver_id, role=UserRole.DRIVER
    )
    picked_up = client.post(f"{request_url}/recoger")
    assert picked_up.status_code == 200
    assert picked_up.json()["status"] == "RECOGIDA"
    assert picked_up.json()["picked_up_at"] is not None
    assert client.post(f"{request_url}/recoger").status_code == 409

    delivered = client.post(f"{request_url}/entregar")
    assert delivered.status_code == 200
    assert delivered.json()["status"] == "ENTREGADA"
    assert delivered.json()["delivered_at"] is not None

    client.actors["current"] = AuthenticatedActor(
        user_id=uuid4(), role=UserRole.DRIVER
    )
    unauthorized_correction = client.post(
        f"{request_url}/corregir-entrega"
    )
    assert unauthorized_correction.status_code == 403

    client.actors["current"] = AuthenticatedActor(
        user_id=driver_id, role=UserRole.DRIVER
    )
    corrected = client.post(f"{request_url}/corregir-entrega")
    assert corrected.status_code == 200
    assert corrected.json()["status"] == "RECOGIDA"
    corrected_pickup_time = datetime.fromisoformat(
        corrected.json()["picked_up_at"]
    ).replace(tzinfo=timezone.utc)
    original_pickup_time = datetime.fromisoformat(
        picked_up.json()["picked_up_at"].replace("Z", "+00:00")
    )
    assert corrected_pickup_time == original_pickup_time
    assert corrected.json()["delivered_at"] is None

    redelivered = client.post(f"{request_url}/entregar")
    assert redelivered.status_code == 200
    assert redelivered.json()["status"] == "ENTREGADA"
    assert redelivered.json()["delivered_at"] is not None

    client.actors["current"] = AuthenticatedActor(
        user_id=comedor_id, role=UserRole.COMEDOR
    )
    confirmed = client.post(
        f"/api/v1/lotes/{lot_id}/confirmar-recepcion",
        json={"received_weight_kg": "11.25", "received_temperature_c": "4.5"},
    )
    assert confirmed.status_code == 200
    assert confirmed.json()["status"] == "COMPLETADO"
    assert confirmed.json()["received_weight_kg"] == "11.25"
    assert float(confirmed.json()["received_temperature_c"]) == 4.5
    assert confirmed.json()["confirmed_at"] is not None

    client.actors["current"] = AuthenticatedActor(
        user_id=driver_id, role=UserRole.DRIVER
    )
    refreshed_requests = client.get(
        "/api/v1/transporte/solicitudes?disponibles=false"
    )
    completed_request = next(
        item for item in refreshed_requests.json() if item["id"] == request_id
    )
    assert completed_request["lot_status"] == "COMPLETADO"

    correction_after_confirmation = client.post(
        f"{request_url}/corregir-entrega"
    )
    assert correction_after_confirmation.status_code == 409


def test_receipt_waits_for_transport_delivery(
    client: TestClient, use_actor
) -> None:
    use_actor(UserRole.DONANTE)
    lot_id = create_lot(client)
    use_actor(UserRole.COMEDOR)
    client.post(
        f"/api/v1/lotes/{lot_id}/reservas",
        json={
            "request_transport": True,
            "delivery_address": "Comedor de prueba, Lima",
        },
    )

    response = client.post(
        f"/api/v1/lotes/{lot_id}/confirmar-recepcion",
        json={"received_weight_kg": "10"},
    )

    assert response.status_code == 409


def test_own_mobility_receipt_and_cold_chain_validation(
    client: TestClient, use_actor
) -> None:
    use_actor(UserRole.DONANTE)
    cold_lot_response = client.post(
        "/api/v1/lotes",
        json={
            "category": "Refrigerados",
            "description": "Lacteos",
            "weight_kg": "8",
            "expires_at": (
                datetime.now(timezone.utc) + timedelta(hours=12)
            ).isoformat(),
            "requires_cold_chain": True,
            "pickup_address": "Mercado Central, Lima",
        },
    )
    lot_id = cold_lot_response.json()["id"]
    use_actor(UserRole.COMEDOR)
    reservation = client.post(
        f"/api/v1/lotes/{lot_id}/reservas",
        json={"request_transport": False},
    )
    assert reservation.status_code == 201

    invalid_weight = client.post(
        f"/api/v1/lotes/{lot_id}/confirmar-recepcion",
        json={"received_weight_kg": "0", "received_temperature_c": "4"},
    )
    missing_temperature = client.post(
        f"/api/v1/lotes/{lot_id}/confirmar-recepcion",
        json={"received_weight_kg": "7.5"},
    )
    assert invalid_weight.status_code == 422
    assert missing_temperature.status_code == 422

    confirmed = client.post(
        f"/api/v1/lotes/{lot_id}/confirmar-recepcion",
        json={"received_weight_kg": "7.5", "received_temperature_c": "4"},
    )
    assert confirmed.status_code == 200
    assert confirmed.json()["status"] == "COMPLETADO"
    assert float(confirmed.json()["received_temperature_c"]) == 4.0


def test_missing_actor_is_rejected(client: TestClient) -> None:
    client.app.dependency_overrides.pop(get_current_actor)

    response = client.get("/api/v1/lotes")

    assert response.status_code == 401
