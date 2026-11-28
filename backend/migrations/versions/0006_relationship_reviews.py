from alembic import op
from fincourt.schema_v6 import relationship_event, relationship_review

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade():
    for table in (relationship_event, relationship_review):
        table.create(op.get_bind())


def downgrade():
    for table in (relationship_review, relationship_event):
        table.drop(op.get_bind())
