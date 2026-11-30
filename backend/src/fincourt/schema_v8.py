from sqlalchemy import JSON, Column, ForeignKey, String, Table

from .schema_v1 import document
from .schema_v7 import dossier, metadata

dossier_asset = Table(
    "dossier_assets",
    metadata,
    Column("document_id", ForeignKey(document.c.id), primary_key=True),
    Column("dossier_id", ForeignKey(dossier.c.id), nullable=False, index=True),
    Column("modality", String(12), nullable=False),
    Column("entries", JSON, nullable=False),
)
