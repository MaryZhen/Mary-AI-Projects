"""Distinguish parsed drafts from user-confirmed source text."""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade():
    # Previously saved resumes were created only after the generation consent step.
    op.add_column(
        "resumes",
        sa.Column(
            "confirmed",
            sa.Boolean(),
            nullable=False,
            server_default=sa.true(),
        ),
    )


def downgrade():
    op.drop_column("resumes", "confirmed")
