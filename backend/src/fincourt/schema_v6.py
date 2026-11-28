from sqlalchemy import JSON, Column, ForeignKey, MetaData, String, Table

metadata = MetaData()
document_ref = Table("documents", metadata, Column("id", String(96), primary_key=True))
relationship_event = Table(
    "relationship_events",
    metadata,
    Column("relationship_id", String(96), primary_key=True),
    Column("document_id", ForeignKey(document_ref.c.id), primary_key=True),
    Column("event_type", String(24), nullable=False),
    Column("participants", JSON, nullable=False),
    Column("citation", JSON, nullable=False),
)
relationship_review = Table(
    "relationship_reviews",
    metadata,
    Column("id", String(64), primary_key=True),
    Column("relationship_id", String(96), nullable=False, index=True),
    Column("as_of", String(10), nullable=False),
    Column("result", JSON, nullable=False),
    Column("created_at", String(40), nullable=False),
)
