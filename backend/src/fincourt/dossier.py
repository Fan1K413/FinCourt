import re
from datetime import date
from typing import Annotated, Literal, NamedTuple
from uuid import uuid4

from pydantic import Field, model_validator
from sqlalchemy import select

from . import lithium
from .documents import DomainError, annotate_page, digest, get_page
from .knowledge import current_state, get_patch, lock_state, propose_patch, validation_is_current
from .models import Decision, Identifier, Input, utc_now
from .schema_v7 import dossier, dossier_run, dossier_tool
from .settlement import (
    attach_asset,
    check_settlement,
    dossier_assets,
    parse_asset,
    verify_settlement_citation,
)
from .transfers import (
    MONEY,
    TRANSFER,
    Reference,
    TransferPatch,
    project_transfer,
    quoted_amounts,
    quoted_consideration,
    release_supports_transfer,
    verified_spans,
)

TRANSFER_TERMS = ("consideration", "closing", "payment")
ANNUAL_OUTPUT = re.compile(r"年产\s*([0-9]+(?:\.[0-9]+)?)\s*((?:万|亿)?(?:吨|件|台|套))")
PRODUCTION_NOT_STARTED = re.compile(r"(?:尚未|未曾|未)(?:开展|开始)(?:实际)?生产")
QUESTION_PREFIX = r"(?:请问|请核对|请确认)?(?:公告中|协议中|披露的?|约定的?|本次|该笔|这笔|标的)*"
QUESTION_AMOUNT = rf"(?:人民币)?{MONEY.pattern}"
QUESTION_STATUS_START = r"(?:是否|有没有|有无)?(?:已经|已)?"
QUESTION_STATUS_END = r"(?:了)?(?:吗|么|没有)?"


class TransferQuestion(NamedTuple):
    pattern: str
    focus: str
    topic: str
    decision: Decision
    reason: str


TRANSFER_QUESTIONS = (
    TransferQuestion(
        r"(?:(?:股权)?转让的?)?(?:约定的?)?(?:对价|价款|价格|金额|款项?)"
        r"(?:是?多少(?:钱)?|为多少|是什么)",
        "consideration",
        "约定对价",
        "SUPPORTED",
        "公告明确披露了协议约定的股权转让对价。",
    ),
    TransferQuestion(
        rf"(?:(?:股权)?转让的?)?(?:股权)?(?:{QUESTION_STATUS_START}(?:完成)?交割"
        rf"|交割{QUESTION_STATUS_START}完成)"
        rf"{QUESTION_STATUS_END}",
        "closing",
        "交割是否完成",
        "INSUFFICIENT",
        "公告约定了交割条件，现有资料缺少交割完成凭证。",
    ),
    TransferQuestion(
        rf"(?:(?:股权)?转让的?)?交割[、和及与](?:到账|付款)(?:是否|有没有)?"
        rf"(?:都|均)?(?:已经|已)?完成{QUESTION_STATUS_END}",
        "closing_and_payment",
        "交割和到账是否完成",
        "INSUFFICIENT",
        "公告披露了交割与付款条款，现有资料缺少交割和到账凭证。",
    ),
    TransferQuestion(
        rf"(?:{QUESTION_AMOUNT})?(?:(?:股权)?转让(?:款项?|价款|对价|价|金额)|(?:股权)?款项?|价款|对价)?"
        rf"{QUESTION_STATUS_START}(?:到[账帐]|收款|支付|付款|付清){QUESTION_STATUS_END}",
        "payment",
        "转让款是否到账",
        "INSUFFICIENT",
        "公告披露了付款约定，现有资料缺少到账凭证。",
    ),
)


def classify_transfer_question(question: str) -> TransferQuestion:
    text = re.sub(r"\s+", "", question).rstrip("?？。")
    for target in TRANSFER_QUESTIONS:
        if re.fullmatch(QUESTION_PREFIX + target.pattern, text):
            return target
    raise DomainError("DOSSIER_QUESTION_SCOPE", "请追问股权转让对价、交割或到账情况")


class DossierInput(Input):
    portfolio_id: Identifier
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


def _portfolio(case, portfolio_id):
    portfolio = case["portfolios"].get(portfolio_id)
    if portfolio is None:
        raise DomainError("DOSSIER_PORTFOLIO", "当前案例没有所选模拟组合")
    return portfolio


def list_dossiers(connection):
    case = lithium.load_case()
    rows = connection.execute(
        select(dossier).order_by(dossier.c.created_at.desc(), dossier.c.id.desc())
    ).mappings()
    return {
        "portfolios": [
            {"id": key, "name": item["name"]} for key, item in case["portfolios"].items()
        ],
        "default_question": case.get("default_question", ""),
        "dossiers": [dict(row) for row in rows],
    }


def create_dossier(connection, payload: DossierInput):
    _portfolio(lithium.load_case(), payload.portfolio_id)
    identifier = uuid4().hex
    connection.execute(
        dossier.insert().values(id=identifier, created_at=utc_now(), **payload.model_dump())
    )
    return get_dossier(connection, identifier)


def _snapshot(connection, entry, as_of):
    case = lithium.load_case()
    portfolio = _portfolio(case, entry["portfolio_id"])
    weights = portfolio.get("weights", {})
    holdings = [
        dict(holding, weight_percent=weights.get(holding["code"], holding["weight_percent"]))
        for holding in case["holdings"]
    ]
    events = lithium.relationship_events(connection, case["id"])
    if not events:
        raise DomainError("DOSSIER_NO_DISCLOSURE", "先导入签署公告后再重审", 409)
    assets = dossier_assets(connection, entry["id"])
    latest = max([events[-1]["published_date"], *(asset["published_date"] for asset in assets)])
    boundary = as_of or date.fromisoformat(latest)
    review = lithium.replay({**case, "holdings": holdings}, events, boundary)
    if not review["events"]:
        raise DomainError("DOSSIER_NO_DISCLOSURE", "截止时点没有已公开的案卷公告", 409)
    evidence = {}
    document_spans = {
        document["metadata"]["id"]: document.get("dossier_evidence", {})
        for document in case["documents"]
    }
    for event in review["events"]:
        primary = event["citation"]
        identity = event["event_type"].lower()
        evidence[identity] = primary
        for label, span in document_spans.get(event["document_id"], {}).items():
            page = get_page(
                connection, event["document_id"], span["page"], primary["parse_version"]
            )
            evidence[label] = annotate_page(
                event["document_id"],
                primary["parse_version"],
                page["number"],
                page["text"],
                span["quote"],
            )
    manifest = {
        "as_of": boundary.isoformat(),
        "dossier_id": entry["id"],
        "portfolio": portfolio["name"],
        "rationale": entry["rationale"],
        "review": review,
        "evidence": evidence,
    }
    consideration = evidence.get("consideration")
    if consideration and assets:
        published = next(
            event["published_date"]
            for event in review["events"]
            if event["document_id"] == consideration["document_id"]
        )
        settlement = check_settlement(assets, consideration, boundary.isoformat(), published)
        if settlement:
            manifest["settlement"] = settlement
            for item in settlement["evidence"]:
                evidence[f"settlement_{item['modality']}"] = item["citation"]
    return {**manifest, "id": digest(manifest)}


def import_dossier_asset(engine, storage, dossier_id, modality, data):
    parsed = parse_asset(data, modality)
    with engine.begin() as connection:
        lock_state(connection)
        entry = get_dossier(connection, dossier_id)
        snapshot = _snapshot(connection, entry, None)
        consideration = snapshot["evidence"].get("consideration")
        if not consideration:
            raise DomainError("DOSSIER_NO_TERMS", "导入终止公告后才能补充付款凭证", 409)
        published = next(
            date.fromisoformat(event["published_date"])
            for event in snapshot["review"]["events"]
            if event["document_id"] == consideration["document_id"]
        )
        return attach_asset(
            connection, storage, dossier_id, modality, parsed, data, consideration, published
        )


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
    state = current_state(connection)
    patch = get_patch(connection, patch_id) if patch_id else None
    if patch and patch["status"] in {"READY_FOR_REVIEW", "APPROVED"}:
        patch["validation_stale"] = not validation_is_current(state, patch)
    return {
        **entry,
        "runs": entries,
        "patch": patch,
        "active_release": state["active_release"],
        "assets": dossier_assets(connection, dossier_id),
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
    if request.kind == "question":
        classify_transfer_question(request.question)
        evidence = snapshot["evidence"]
        if not set(TRANSFER_TERMS).issubset(evidence):
            raise DomainError("DOSSIER_NO_TERMS", "截止时点尚未披露股权转让条款", 409)
        amounts = quoted_amounts(request.question)
        if (
            amounts
            and amounts[0].normalized()
            != quoted_consideration(evidence["consideration"]["text"]).normalized()
        ):
            raise DomainError("DOSSIER_QUESTION_AMOUNT", "追问中的金额与公告约定对价不一致")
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
        question = classify_transfer_question(run["question"])
        extras = (
            tuple(key for key in available if key.startswith("settlement_"))
            if question.focus in {"payment", "closing_and_payment"}
            else ()
        )
        return (*TRANSFER_TERMS, *extras)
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
        if key.startswith("settlement_"):
            verify_settlement_citation(connection, storage, citation)
        else:
            verified_spans(connection, storage, [_reference(citation)])
    return {key: evidence[key] for key in keys}


def question_decision(run, question: TransferQuestion) -> Decision:
    settlement = run["snapshot"].get("settlement")
    if question.focus == "payment" and settlement and settlement["status"] == "CREDITED":
        return "SUPPORTED"
    return question.decision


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
    amount = quoted_consideration(evidence["consideration"]["text"])
    return transfer_candidate(run, amount, *TRANSFER_TERMS)


def _capacity(evidence):
    planned = evidence.get("planned")
    planned_text = planned["text"] if planned else "未见规划产能披露"
    quantity = ANNUAL_OUTPUT.search(planned_text)
    actual = evidence.get("production")
    actual_text = actual["text"] if actual else "未见实际投产披露"
    if PRODUCTION_NOT_STARTED.search(re.sub(r"\s+", "", actual_text)):
        actual_text = "未开展实际生产"
    return {
        "planned": {
            "value": f"{quantity[1]} {quantity[2]}/年" if quantity else planned_text,
            "citation": planned,
        },
        "actual": {"status": actual_text, "citation": actual},
    }


def _clarification(review, citation):
    if citation is None:
        return None
    source = next(
        event for event in review["events"] if event["document_id"] == citation["document_id"]
    )
    names = {holding["code"]: holding["name"] for holding in review["holdings"]}
    return {"speaker": names.get(source["subject"], source["subject"]), "citation": citation}


def execute_result(connection, storage, run, candidate=None):
    snapshot = run["snapshot"]
    review = snapshot["review"]
    evidence = snapshot["evidence"]
    reason = (
        "终止公告明确终止原合资经营协议。"
        if review["relationship_state"] == "TERMINATED"
        else "签约公告披露双方签署合资经营协议。"
    )
    expanded = release_supports_transfer(connection, run["release_id"])
    result = {
        "decision": review["review"]["decision"],
        "reason": reason,
        "capacity": _capacity(evidence),
        "clarification": _clarification(review, evidence.get("clarification")),
        "transfer": None,
    }
    if set(TRANSFER_TERMS).issubset(evidence) and (candidate or expanded):
        candidate = candidate or fixture_transfer_candidate(run)
        result["transfer"] = project_transfer(connection, storage, candidate.example)
    if run["kind"] == "question":
        question = classify_transfer_question(run["question"])
        result["decision"] = question_decision(run, question)
        result["reason"] = question.reason
        settlement = snapshot.get("settlement")
        if settlement and question.focus in {"payment", "closing_and_payment"}:
            result["settlement"] = settlement
            if settlement["status"] == "CREDITED":
                result["reason"] = (
                    "模拟付款流水和到账扫描件一致。"
                    if question.focus == "payment"
                    else "已匹配模拟到账凭证，交割仍缺完成凭证。"
                )
            elif len(settlement["evidence"]) == 2:
                result["reason"] = "两份模拟凭证未能匹配同一笔交易。"
            elif settlement["evidence"][0]["modality"] == "ledger":
                result["reason"] = "已找到模拟付款流水，仍缺少相匹配的到账扫描件。"
            else:
                result["reason"] = "已找到模拟到账扫描件，仍缺少相匹配的付款流水。"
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
    if settlement := result.get("settlement"):
        status = "已匹配付款流水与扫描件" if settlement["status"] == "CREDITED" else "待补证"
        lines.append(f"- 模拟到账核验：{status}。付款流水和扫描件为模拟资料。")
    lines.extend(["", "## 原文定位", ""])
    sources = {event["document_id"]: event for event in review["events"]}
    for key, span in snapshot["evidence"].items():
        if key.startswith("settlement_") and not settlement:
            continue
        source = sources.get(span["document_id"], {"title": "模拟付款凭证", "source_url": None})
        lines.extend(
            [
                f"- {key} · {source['title']} · 第 {span['page']} 页 · "
                f"字符 {span['start']}–{span['end']} · 解析版本 {span['parse_version']}",
                f"  {source['source_url'] or span['document_id']}",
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
