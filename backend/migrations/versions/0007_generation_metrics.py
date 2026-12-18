"""Add telemetry and guardrail metrics JSON column to generations."""

import sqlalchemy as sa
from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "generations",
        sa.Column("metrics", sa.JSON(), nullable=True),
    )


def downgrade():
    op.drop_column("generations", "metrics")
