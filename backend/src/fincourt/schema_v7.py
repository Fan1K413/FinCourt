from sqlalchemy import JSON, Column, ForeignKey, MetaData, String, Table

metadata = MetaData()
dossier = Table(
    "research_dossiers",
    metadata,
    Column("id", String(64), primary_key=True),
    Column("portfolio_id", String(40), nullable=False),
    Column("rationale", String(600), nullable=False),
    Column("created_at", String(40), nullable=False),
)
dossier_run = Table(
    "dossier_runs",
    metadata,
    Column("id", String(64), primary_key=True),
    Column("dossier_id", ForeignKey(dossier.c.id), nullable=False, index=True),
    Column("kind", String(12), nullable=False),
    Column("status", String(16), nullable=False),
    Column("mode", String(12), nullable=False),
    Column("cutoff", String(10), nullable=False),
    Column("release_id", String(64), nullable=False),
    Column("snapshot", JSON, nullable=False),
    Column("result", JSON),
    Column("question", String(400)),
    Column("comparison_id", String(64)),
    Column("created_at", String(40), nullable=False),
)
dossier_tool = Table(
    "dossier_tool_calls",
    metadata,
    Column("id", String(64), primary_key=True),
    Column("run_id", ForeignKey(dossier_run.c.id), nullable=False, index=True),
    Column("tool", String(40), nullable=False),
    Column("outcome", JSON, nullable=False),
    Column("called_at", String(40), nullable=False),
)
