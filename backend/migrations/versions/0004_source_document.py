"""Keep reviewed source structure separate from uploaded text."""

import sqlalchemy as sa
from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("resumes", sa.Column("source_document", sa.JSON(), nullable=True))


def downgrade():
    op.drop_column("resumes", "source_document")
