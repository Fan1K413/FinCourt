from alembic import op
from fincourt.schema_v7 import dossier, dossier_run, dossier_tool

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade():
    for table in (dossier, dossier_run, dossier_tool):
        table.create(op.get_bind())


def downgrade():
    for table in (dossier_tool, dossier_run, dossier):
        table.drop(op.get_bind())
