import re
from datetime import date
from typing import Annotated, Literal
from uuid import uuid4

from pydantic import Field, model_validator
from sqlalchemy import select

from . import lithium
from . import schema_v1 as db
from .documents import DomainError, annotate_page, digest, get_page
from .knowledge import current_state, get_patch, lock_state, propose_patch
from .models import Identifier, Input, utc_now
from .schema_v7 import dossier, dossier_run, dossier_tool
from .transfers import TRANSFER, Reference, TransferPatch, project_transfer, verified_spans

PORTFOLIOS = {
    "materials": {"name": "新能源材料组合", "weights": (30, 25, 45)},
    "balanced": {"name": "均衡研究组合", "weights": (20, 15, 65)},
}
TRANSFER_TERMS = ("consideration", "closing", "payment")
QUOTES = {
    "SIGNED": {
        "planned": (2, "规划建设年产 5 万吨碳\n酸锂产能项目"),
    },
    "TERMINATED": {
        "production": (3, "截至本公告披露日，合资公司尚未开展实际生产及业务经营"),
        "consideration": (2, "股权转让对价\n为人民币 787.03 万元"),
        "closing": (2, "标的股权转让完成工商变更登记之日即为交割日"),
        "payment": (
            3,
            "自本协议签署生效后 15 个工作日内，甲方或其指定方向江西永兴新能源指定\n账户支付标的股权的转让价款",
        ),
    },
}


class DossierInput(Input):
    portfolio_id: Literal["materials", "balanced"]
    rationale: Annotated[str, Field(min_length=3, max_length=600)]


class DossierRunInput(Input):
    kind: Literal["review", "question", "replay"]
    as_of: date | None = None
    question: Annotated[str, Field(min_length=3, max_length=400)] | None = None
    comparison_id: Identifier | None = None

    @model_validator(mode="after")
    def matching_inputs(self):
        if (self.kind == "question") != bool(self.question):
            raise ValueError("追问需要输入问题")
        if (self.kind == "replay") != bool(self.comparison_id):
            raise ValueError("复跑需要指定原审查记录")
        if self.as_of == date.max or (self.comparison_id and self.as_of):
            raise ValueError("复跑沿用原记录的截止日")
        return self


def _get(connection, table, identifier, code, message):
    row = connection.execute(select(table).where(table.c.id == identifier)).mappings().first()
    if row is None:
        raise DomainError(code, message, 404)
    return dict(row)


def get_dossier(connection, dossier_id):
    return _get(connection, dossier, dossier_id, "DOSSIER_NOT_FOUND", "投研案卷不存在")


def list_dossiers(connection):
    rows = connection.execute(
        select(dossier).order_by(dossier.c.created_at.desc(), dossier.c.id.desc())
    ).mappings()
    return {
        "portfolios": [{"id": key, "name": item["name"]} for key, item in PORTFOLIOS.items()],
        "dossiers": [dict(row) for row in rows],
    }


def create_dossier(connection, payload: DossierInput):
    identifier = uuid4().hex
    connection.execute(
        dossier.insert().values(id=identifier, created_at=utc_now(), **payload.model_dump())
    )
    return get_dossier(connection, identifier)


def _snapshot(connection, entry, as_of):
    case = lithium.load_case()
    weights = PORTFOLIOS[entry["portfolio_id"]]["weights"]
    case["holdings"] = [
        dict(holding, weight_percent=weight) for holding, weight in zip(case["holdings"], weights)
    ]
    events = lithium.relationship_events(connection, case["id"])
    if not events:
        raise DomainError("DOSSIER_NO_DISCLOSURE", "先导入签署公告后再重审", 409)
    boundary = as_of or date.fromisoformat(events[-1]["published_date"])
    review = lithium.replay(case, events, boundary)
    if not review["events"]:
        raise DomainError("DOSSIER_NO_DISCLOSURE", "截止时点没有已公开的案卷公告", 409)
    evidence = {}
    for event in review["events"]:
        primary = event["citation"]
        identity = event["event_type"].lower()
        evidence[identity] = primary
        for label, (page_no, quote) in QUOTES.get(event["event_type"], {}).items():
            page = get_page(connection, event["document_id"], page_no, primary["parse_version"])
            evidence[label] = annotate_page(
                event["document_id"], primary["parse_version"], page_no, page["text"], quote
            )
    manifest = {
        "as_of": boundary.isoformat(),
        "dossier_id": entry["id"],
        "portfolio": PORTFOLIOS[entry["portfolio_id"]]["name"],
        "rationale": entry["rationale"],
        "review": review,
        "evidence": evidence,
    }
    return {**manifest, "id": digest(manifest)}


def get_run(connection, run_id):
    return _get(connection, dossier_run, run_id, "DOSSIER_RUN_NOT_FOUND", "案卷审查记录不存在")


def run_tools(connection, run_id):
    return [
        dict(row)
        for row in connection.execute(
            select(dossier_tool)
            .where(dossier_tool.c.run_id == run_id)
            .order_by(dossier_tool.c.called_at, dossier_tool.c.id)
        ).mappings()
    ]


def record_case_tool(connection, run_id, name, outcome):
    connection.execute(
        dossier_tool.insert().values(
            id=uuid4().hex, run_id=run_id, tool=name, outcome=outcome, called_at=utc_now()
        )
    )


def dossier_detail(connection, dossier_id):
    entry = get_dossier(connection, dossier_id)
    runs = connection.execute(
        select(dossier_run)
        .where(dossier_run.c.dossier_id == dossier_id)
        .order_by(dossier_run.c.created_at, dossier_run.c.id)
    ).mappings()
    entries = [dict(row) for row in runs]
    patch_id = next(
        (
            row["result"]["patch_id"]
            for row in reversed(entries)
            if row["result"] and row["result"].get("patch_id")
        ),
        None,
    )
    return {
        **entry,
        "runs": entries,
        "patch": get_patch(connection, patch_id) if patch_id else None,
        "active_release": current_state(connection)["active_release"],
    }


def start_run(connection, dossier_id, request: DossierRunInput, mode):
    release_id = lock_state(connection)["active_release"]
    entry = get_dossier(connection, dossier_id)
    if request.kind == "replay":
        original = get_run(connection, request.comparison_id)
        if (
            original["dossier_id"] != dossier_id
            or original["kind"] == "question"
            or (original["status"] != "SUCCEEDED")
        ):
            raise DomainError("DOSSIER_REPLAY", "只能用本案卷已完成的审查记录复跑", 409)
        snapshot = original["snapshot"]
    else:
        snapshot = _snapshot(connection, entry, request.as_of)
    if request.kind == "question" and not set(TRANSFER_TERMS).issubset(snapshot["evidence"]):
        raise DomainError("DOSSIER_NO_TERMS", "截止时点尚未披露股权转让条款", 409)
    identifier = uuid4().hex
    connection.execute(
        dossier_run.insert().values(
            id=identifier,
            dossier_id=dossier_id,
            mode=mode,
            kind=request.kind,
            status="RUNNING",
            cutoff=snapshot["as_of"],
            release_id=release_id,
            snapshot=snapshot,
            question=request.question,
            comparison_id=request.comparison_id,
            created_at=utc_now(),
        )
    )
    return get_run(connection, identifier)


def evidence_keys(run):
    snapshot = run["snapshot"]
    available = snapshot["evidence"]
    if run["kind"] == "question":
        return TRANSFER_TERMS
    primary = snapshot["review"]["relationship_state"]
    return tuple(
        key
        for key in (
            primary.lower() if primary else None,
            "planned",
            "production",
            "clarification",
            *TRANSFER_TERMS,
        )
        if key in available
    )


def read_evidence(connection, storage, run):
    evidence = run["snapshot"]["evidence"]
    keys = evidence_keys(run)
    for key in keys:
        citation = evidence[key]
        verified_spans(connection, storage, [_reference(citation)])
    return {key: evidence[key] for key in keys}


def _reference(citation):
    return Reference(
        document_id=citation["document_id"],
        version=citation["parse_version"],
        page=citation["page"],
        quote=citation["text"],
    )


def transfer_candidate(run, amount, consideration, closing, payment):
    keys = (consideration, closing, payment)
    if keys != TRANSFER_TERMS:
        raise DomainError("DOSSIER_EVIDENCE", "候选须引用对应的对价、交割与付款条款")
    available = run["snapshot"]["evidence"]
    example = {
        "amount": amount,
        **{
            field: _reference(available[key])
            for field, key in zip(
                ("amount_reference", "closing_reference", "payment_reference"), keys
            )
        },
    }
    return TransferPatch.model_validate(
        {
            "scope": "EQUITY_TRANSFER",
            "base_release": run["release_id"],
            "gap": "当前关系审查记录协议终止，缺少股权交易对价、交割和到账的独立表达。",
            "migration": "使用原公告的独立条款建立转让记录。缺少履约凭证的字段留待核实。",
            "operations": [
                {
                    "op": "ADD_TYPE",
                    "id": TRANSFER,
                    "definition": "有约定交易对价及独立交割、付款条款的权益转移事项。",
                    "fields": list(TRANSFER_TERMS),
                }
            ],
            "example": example,
        }
    )


def fixture_transfer_candidate(run):
    evidence = run["snapshot"]["evidence"]
    series = re.search(r"([\d.]+)\s*万元", evidence["consideration"]["text"])
    amount = {"value": series[1], "unit": "wan_yuan", "currency": "CNY"}
    return transfer_candidate(run, amount, *TRANSFER_TERMS)


def execute_result(connection, storage, run, candidate=None):
    snapshot = run["snapshot"]
    review = snapshot["review"]
    evidence = snapshot["evidence"]
    reason = (
        "终止公告明确终止原合资经营协议。"
        if review["relationship_state"] == "TERMINATED"
        else "签约公告披露双方签署合资经营协议。"
    )
    release = connection.scalar(
        select(db.release.c.manifest).where(db.release.c.id == run["release_id"])
    )
    expanded = TRANSFER in release.get("concepts", {})
    result = {
        "decision": review["review"]["decision"],
        "reason": reason,
        "capacity": {
            "planned": {"value": "5 万吨/年", "citation": evidence["planned"]},
            "actual": {
                "status": "未开展实际生产" if "production" in evidence else "未见实际投产披露",
                "citation": evidence.get("production"),
            },
        },
        "clarification": (
            {"speaker": "宁德时代", "citation": evidence["clarification"]}
            if "clarification" in evidence
            else None
        ),
        "transfer": None,
    }
    if set(TRANSFER_TERMS).issubset(evidence) and (candidate or expanded):
        candidate = candidate or fixture_transfer_candidate(run)
        result["transfer"] = project_transfer(connection, storage, candidate.example)
    if run["kind"] == "question":
        result["decision"] = "INSUFFICIENT"
        result["reason"] = "公告披露了约定对价与履约条款，现有资料缺少交割和到账凭证。"
        if not expanded:
            result["patch_id"] = propose_patch(connection, candidate)["id"]
    return result


def report(run):
    if run["status"] != "SUCCEEDED":
        raise DomainError("DOSSIER_REPORT", "只有已完成的案卷记录可以导出", 409)
    snapshot = run["snapshot"]
    result = run["result"]
    review = snapshot["review"]
    lines = [
        "# 投研复核意见",
        "",
        f"- 截止时点：{run['cutoff']} 日终（Asia/Shanghai）",
        f"- 知识版本：{run['release_id']}",
        f"- 资料快照：{snapshot['id']}",
        f"- 审查记录：{run['id']}",
        f"- 执行模式：{run['mode']}",
        f"- 组合：{snapshot['portfolio']}（模拟持仓）",
        "",
        f"跟踪观点：{review['review']['thesis']}",
        f"立案依据：{snapshot['rationale']}",
        f"复核结论：{result['reason']}",
        f"事项涉及持仓权重：{review['affected_weight_percent']}%",
        f"规划产能：{result['capacity']['planned']['value']}",
        f"实际投产：{result['capacity']['actual']['status']}",
    ]
    if run["question"]:
        lines.append(f"复核问题：{run['question']}")
    if run["comparison_id"]:
        lines.append(f"原审查记录：{run['comparison_id']}")
    if result["transfer"]:
        transfer = result["transfer"]
        amount = transfer["consideration"]["amount"]
        unit = {"yuan": "元", "wan_yuan": "万元", "yi_yuan": "亿元"}[amount["unit"]]
        lines.extend(
            [
                "",
                f"- 约定对价：{amount['value']} {unit}",
                f"- 交割待核实：{transfer['closing']['needed']}",
                f"- 到账待核实：{transfer['payment']['needed']}",
            ]
        )
    if result["clarification"]:
        lines.append(f"- 补充说明主体：{result['clarification']['speaker']}")
    lines.extend(["", "## 原文定位", ""])
    sources = {event["document_id"]: event for event in review["events"]}
    for key, span in snapshot["evidence"].items():
        source = sources[span["document_id"]]
        lines.extend(
            [
                f"- {key} · {source['title']} · 第 {span['page']} 页 · "
                f"字符 {span['start']}–{span['end']} · 解析版本 {span['parse_version']}",
                f"  {source['source_url'] or source['document_id']}",
                "  > " + span["text"].replace("\n", " "),
            ]
        )
    return "\n".join([*lines, ""])


def finish_run(connection, run_id, status, result):
    connection.execute(
        dossier_run.update()
        .where(dossier_run.c.id == run_id, dossier_run.c.status == "RUNNING")
        .values(status=status, result=result)
    )
    return {**get_run(connection, run_id), "tool_calls": run_tools(connection, run_id)}
