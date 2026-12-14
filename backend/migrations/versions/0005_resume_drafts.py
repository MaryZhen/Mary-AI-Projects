"""Version drafts and link edits to their published resume."""

import sqlalchemy as sa
from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "resumes", sa.Column("parent_resume_id", sa.String(32), nullable=True)
    )
    op.add_column("resumes", sa.Column("parent_revision", sa.Integer(), nullable=True))
    op.add_column(
        "resumes",
        sa.Column("revision", sa.Integer(), server_default="1", nullable=False),
    )


def downgrade():
    op.drop_column("resumes", "revision")
    op.drop_column("resumes", "parent_resume_id")
    op.drop_column("resumes", "parent_revision")
