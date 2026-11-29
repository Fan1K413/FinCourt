import json
from datetime import date

from sqlalchemy import select

from . import schema_v1 as db
from .database import ROOT
from .demo import demo_content
from .documents import DomainError, annotate_page, digest, get_page, import_document
from .knowledge import lock_state
from .models import Cutoff, utc_now
from .schema_v6 import relationship_event, relationship_review

STAGES = ("signing", "termination", "clarification")
RULE = "JOINT_VENTURE_CONTINUATION_V1"
DECISIONS = {"SIGNED": "SUPPORTED", "TERMINATED": "REFUTED"}


def load_case():
    path = ROOT / "examples" / "lithium-joint-venture.json"
    return json.loads(path.read_text(encoding="utf-8"))


def relationship_events(connection, relationship_id):
    return [
        dict(row)
        for row in connection.execute(
            select(
                relationship_event,
                db.document.c.title,
                db.document.c.subject,
                db.document.c.source_url,
                db.document.c.published_date,
                db.document.c.published_at,
                db.document.c.sha256,
            )
            .join(db.document, db.document.c.id == relationship_event.c.document_id)
            .where(relationship_event.c.relationship_id == relationship_id)
            .order_by(db.document.c.published_date, relationship_event.c.document_id)
        ).mappings()
    ]


def replay(case, events, as_of):
    cutoff = Cutoff(date=as_of)
    visible = [
        event for event in events if cutoff.includes(event["published_date"], event["published_at"])
    ]
    state_events = [event for event in visible if event["event_type"] in DECISIONS]
    current = state_events[-1] if state_events else None
    participants = set(current["participants"]) if current else set()
    state = current["event_type"] if current else None
    holdings = [
        {**holding, "related": holding["code"] in participants} for holding in case["holdings"]
    ]
    related_weight = sum(holding["weight_percent"] for holding in holdings if holding["related"])
    result = {
        "as_of": as_of.isoformat(),
        "cutoff": cutoff.model_dump(mode="json", exclude_none=True),
        "rule": RULE,
        "events": visible,
        "relationship_state": state,
        "holdings": holdings,
        "related_weight_percent": related_weight,
        "affected_weight_percent": related_weight if state == "TERMINATED" else 0,
        "review": {
            "thesis": case["thesis"],
            "decision": DECISIONS.get(state, "INSUFFICIENT"),
            "previous_decision": DECISIONS[state_events[-2]["event_type"]]
            if len(state_events) > 1
            else None,
            "evidence_id": current["citation"]["id"] if current else None,
        },
    }
    return {"id": digest([case["id"], result]), **result}


def case_view(connection, as_of: date | None = None):
    case = load_case()
    saved = list(
        connection.execute(
            select(relationship_review)
            .where(relationship_review.c.relationship_id == case["id"])
            .order_by(relationship_review.c.as_of, relationship_review.c.id)
        ).mappings()
    )
    applied = {row["as_of"] for row in saved}
    staged_dates = [entry["metadata"]["published_date"] for entry in case["documents"]]
    next_stage = next(
        (stage for stage, day in zip(STAGES, staged_dates) if day not in applied), None
    )
    boundary = as_of or (date.fromisoformat(saved[-1]["as_of"]) if saved else None)
    result = None
    if boundary:
        result = next(
            (row["result"] for row in saved if row["as_of"] == boundary.isoformat()), None
        )
        if result is None:
            result = replay(case, relationship_events(connection, case["id"]), boundary)
    return {
        "title": case["title"],
        "stage_labels": case.get("stage_labels", {}),
        "next_stage": next_stage,
        "history": [
            {
                "id": row["id"],
                "as_of": row["as_of"],
                "decision": row["result"]["review"]["decision"],
                "event_type": row["result"]["events"][-1]["event_type"],
            }
            for row in saved
        ],
        "result": result,
    }


def import_stage(engine, storage, stage):
    case = load_case()
    entries = case["documents"] if stage == "all" else case["documents"][: STAGES.index(stage) + 1]
    with engine.connect() as connection:
        imported = {event["document_id"] for event in relationship_events(connection, case["id"])}
        pending = [entry for entry in entries if entry["metadata"]["id"] not in imported]
        if not pending:
            return case_view(connection)
    # Download and verify the fixed sources before opening a write transaction.
    try:
        sources = [(entry, *demo_content(entry, download=True)) for entry in pending]
    except OSError as error:
        raise DomainError(
            "LITHIUM_SOURCE_UNAVAILABLE", "暂时无法读取巨潮资讯公告，请重试", 503
        ) from error

    with engine.begin() as connection:
        # Document imports already serialize against this row. Apply each stage atomically.
        lock_state(connection)
        events = relationship_events(connection, case["id"])
        imported = {event["document_id"] for event in events}
        participants = entries[0]["participants"]
        for entry, content, media_type in sources:
            if entry["metadata"]["id"] in imported:
                continue
            document = import_document(connection, storage, entry["metadata"], content, media_type)
            page = get_page(
                connection, document["id"], entry["page"], document["parses"][0]["version"]
            )
            citation = annotate_page(
                document["id"], page["parse_version"], page["number"], page["text"], entry["quote"]
            )
            connection.execute(
                relationship_event.insert().values(
                    relationship_id=case["id"],
                    document_id=document["id"],
                    event_type=entry["event"],
                    participants=participants,
                    citation=citation,
                )
            )
            result = replay(
                case,
                relationship_events(connection, case["id"]),
                date.fromisoformat(document["published_date"]),
            )
            connection.execute(
                relationship_review.insert().values(
                    id=result["id"],
                    relationship_id=case["id"],
                    as_of=result["as_of"],
                    result=result,
                    created_at=utc_now(),
                )
            )
        return case_view(connection)
