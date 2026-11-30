from alembic import op
from fincourt.schema_v8 import dossier_asset

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade():
    dossier_asset.create(op.get_bind())


def downgrade():
    dossier_asset.drop(op.get_bind())
