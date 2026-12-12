from datetime import datetime, timedelta, timezone
from decimal import Decimal

from fastapi.testclient import TestClient

from app.db.models import Lot, LotStatus, UserRole
from app.image_storage import MAX_IMAGE_SIZE_BYTES


PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


def create_completed_lot(
    client: TestClient,
    *,
    weight: str,
    received_weight: str,
    duration_minutes: int,
) -> None:
    confirmed_at = datetime.now(timezone.utc)
    with client.app.state.session_factory() as session:
        session.add(
            Lot(
                donor_id=client.user_ids[UserRole.DONANTE],
                category="Frescos",
                description="Lote de prueba",
                weight_kg=Decimal(weight),
                expires_at=confirmed_at + timedelta(days=1),
                requires_cold_chain=False,
                pickup_address="Mercado Central",
                status=LotStatus.COMPLETADO,
                received_weight_kg=Decimal(received_weight),
                confirmed_at=confirmed_at,
                created_at=confirmed_at - timedelta(minutes=duration_minutes),
            )
        )
        session.commit()


def test_admin_report_uses_only_completed_lots_with_receipt_data(
    client: TestClient, use_actor
) -> None:
    create_completed_lot(
        client, weight="12.50", received_weight="11.25", duration_minutes=120
    )
    create_completed_lot(
        client, weight="8.00", received_weight="7.50", duration_minutes=60
    )
    with client.app.state.session_factory() as session:
        session.add(
            Lot(
                donor_id=client.user_ids[UserRole.DONANTE],
                category="Frescos",
                description="No completado",
                weight_kg=Decimal("100"),
                expires_at=datetime.now(timezone.utc) + timedelta(days=1),
                requires_cold_chain=False,
                pickup_address="Mercado Central",
                status=LotStatus.RESERVADO,
            )
        )
        session.add(
            Lot(
                donor_id=client.user_ids[UserRole.DONANTE],
                category="Frescos",
                description="Recepción incompleta",
                weight_kg=Decimal("50"),
                expires_at=datetime.now(timezone.utc) + timedelta(days=1),
                requires_cold_chain=False,
                pickup_address="Mercado Central",
                status=LotStatus.COMPLETADO,
            )
        )
        session.commit()

    use_actor(UserRole.DONANTE)
    assert client.get("/api/v1/admin/reportes").status_code == 403

    use_actor(UserRole.ADMIN)
    response = client.get("/api/v1/admin/reportes")

    assert response.status_code == 200
    assert response.json() == {
        "completed_lots": 2,
        "declared_weight_kg": "20.50",
        "received_weight_kg": "18.75",
        "average_confirmation_minutes": "90.00",
    }


def test_admin_report_returns_empty_totals_without_static_metrics(
    client: TestClient, use_actor
) -> None:
    use_actor(UserRole.ADMIN)

    response = client.get("/api/v1/admin/reportes")

    assert response.status_code == 200
    assert response.json() == {
        "completed_lots": 0,
        "declared_weight_kg": "0",
        "received_weight_kg": "0",
        "average_confirmation_minutes": None,
    }


def test_donor_can_upload_a_persisted_image_without_storing_it_in_sql(
    client: TestClient, use_actor
) -> None:
    use_actor(UserRole.DONANTE)
    response = client.post(
        "/api/v1/lotes/imagen",
        data={
            "category": "Frescos",
            "description": "Verduras frescas",
            "weight_kg": "12.5",
            "expires_at": (
                datetime.now(timezone.utc) + timedelta(days=1)
            ).isoformat(),
            "requires_cold_chain": "false",
            "pickup_address": "Mercado Central",
        },
        files={"image_file": ("verduras.png", PNG_SIGNATURE, "image/png")},
    )

    assert response.status_code == 201
    image_url = response.json()["image_url"]
    assert image_url.startswith("/uploads/")
    image_path = client.app.state.uploads_directory / image_url.rsplit("/", 1)[1]
    assert image_path.read_bytes() == PNG_SIGNATURE
    assert client.get(image_url).content == PNG_SIGNATURE


def test_upload_rejects_unapproved_types_and_files_over_the_size_limit(
    client: TestClient, use_actor
) -> None:
    use_actor(UserRole.DONANTE)
    form = {
        "category": "Frescos",
        "description": "Verduras frescas",
        "weight_kg": "12.5",
        "expires_at": (
            datetime.now(timezone.utc) + timedelta(days=1)
        ).isoformat(),
        "requires_cold_chain": "false",
        "pickup_address": "Mercado Central",
    }

    unsupported = client.post(
        "/api/v1/lotes/imagen",
        data=form,
        files={"image_file": ("nota.txt", b"texto", "text/plain")},
    )
    invalid_signature = client.post(
        "/api/v1/lotes/imagen",
        data=form,
        files={"image_file": ("falso.png", b"not a png", "image/png")},
    )
    oversized = client.post(
        "/api/v1/lotes/imagen",
        data=form,
        files={
            "image_file": (
                "grande.png",
                PNG_SIGNATURE + b"x" * (MAX_IMAGE_SIZE_BYTES + 1),
                "image/png",
            )
        },
    )

    assert unsupported.status_code == 415
    assert invalid_signature.status_code == 415
    assert oversized.status_code == 413
    assert list(client.app.state.uploads_directory.iterdir()) == []


def test_upload_rejects_an_image_url_in_the_same_request(
    client: TestClient, use_actor
) -> None:
    use_actor(UserRole.DONANTE)
    response = client.post(
        "/api/v1/lotes/imagen",
        data={
            "category": "Frescos",
            "description": "Verduras frescas",
            "weight_kg": "12.5",
            "expires_at": (
                datetime.now(timezone.utc) + timedelta(days=1)
            ).isoformat(),
            "pickup_address": "Mercado Central",
            "image_url": "https://example.test/imagen.png",
        },
        files={"image_file": ("verduras.png", PNG_SIGNATURE, "image/png")},
    )

    assert response.status_code == 422
    assert list(client.app.state.uploads_directory.iterdir()) == []
