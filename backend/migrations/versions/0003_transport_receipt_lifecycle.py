"""Add transport lifecycle and lot receipt fields.

Revision ID: 0003_transport_receipt_lifecycle
Revises: 0002_user_rejection_reason
"""

from typing import Sequence

from alembic import op
import sqlalchemy as sa

revision: str = "0003_transport_receipt_lifecycle"
down_revision: str | None = "0002_user_rejection_reason"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "lots",
        sa.Column("received_weight_kg", sa.Numeric(10, 2), nullable=True),
    )
    op.add_column(
        "lots",
        sa.Column("received_temperature_c", sa.Numeric(5, 2), nullable=True),
    )
    op.add_column(
        "lots",
        sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "transport_requests",
        sa.Column("picked_up_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "transport_requests",
        sa.Column("delivered_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("transport_requests", "delivered_at")
    op.drop_column("transport_requests", "picked_up_at")
    op.drop_column("lots", "confirmed_at")
    op.drop_column("lots", "received_temperature_c")
    op.drop_column("lots", "received_weight_kg")
