import json

import httpx
from fastapi.testclient import TestClient
from fincourt import lithium
from fincourt.api import create_app
from fincourt.database import Settings
from fincourt.dossier_execution import request_submission
from fincourt.mcp_tools import create_mcp
from mcp.shared.memory import create_connected_server_and_client_session


def arrange_case(monkeypatch, manifest=None):
    if manifest is None:
        manifest = lithium.load_case()
    for entry in manifest["documents"]:
        pages = {entry["page"]: [entry["quote"]]}
        for span in entry.get("dossier_evidence", {}).values():
            pages.setdefault(span["page"], []).append(span["quote"])
        entry["metadata"]["source_kind"] = "SIMULATED"
        entry["text"] = "\f".join(
            "\n".join(pages.get(number, ["Cover"])) for number in range(1, max(pages) + 1)
        )
    monkeypatch.setattr(lithium, "load_case", lambda: manifest)


def open_case(client, portfolio="materials"):
    response = client.post(
        "/api/lithium-dossiers", json={"portfolio_id": portfolio, "rationale": "跟踪合资规划进展"}
    )
    assert response.status_code == 201, response.text
    return f"/api/lithium-dossiers/{response.json()['id']}"


def run(client, path, kind, **inputs):
    response = client.post(path + "/runs", json={"kind": kind, **inputs})
    assert response.status_code == 201, response.text
    return response.json()


def import_stage(client, stage):
    response = client.post("/api/lithium-case/" + stage)
    assert response.status_code == 200, response.text


def test_dossier_reads_company_labels_and_figures_from_case_data(workspace, monkeypatch):
    _, _, client = workspace
    manifest = lithium.load_case()
    issuer = manifest["holdings"][1]
    issuer["name"] = "示例公司"
    manifest["portfolios"] = {
        "growth": {"name": "示例组合", "weights": {"002756": 5, issuer["code"]: 10, "600900": 85}}
    }
    manifest["stage_labels"]["clarification"] = "导入示例公司说明"
    manifest["default_question"] = "约定的 1,200,000 元是否到账？"
    manifest["documents"][0]["dossier_evidence"]["planned"]["quote"] = "规划年产 2.5 万件产品"
    manifest["documents"][1]["dossier_evidence"]["consideration"]["quote"] = (
        "股权转让对价为人民币 1,200,000 元。"
    )
    arrange_case(monkeypatch, manifest)

    overview = client.get("/api/lithium-dossiers").json()
    assert overview["portfolios"] == [{"id": "growth", "name": "示例组合"}]
    assert overview["default_question"] == manifest["default_question"]
    assert client.get("/api/lithium-case").json()["stage_labels"] == manifest["stage_labels"]
    invalid = client.post(
        "/api/lithium-dossiers", json={"portfolio_id": "materials", "rationale": "查找合资公告"}
    )
    assert invalid.status_code == 422

    path = open_case(client, "growth")
    import_stage(client, "clarification")
    answer = run(client, path, "question", question=manifest["default_question"])
    assert answer["snapshot"]["review"]["affected_weight_percent"] == 15
    assert answer["result"]["capacity"]["planned"]["value"] == "2.5 万件/年"
    assert answer["result"]["clarification"]["speaker"] == "示例公司"
    assert answer["result"]["transfer"]["consideration"]["amount"] == {
        "value": "1200000",
        "unit": "yuan",
        "currency": "CNY",
    }
    price = run(client, path, "question", question="约定的股权转让对价是多少？")
    assert price["result"]["decision"] == "SUPPORTED"
    assert "对价" in price["result"]["reason"]
    closing = run(client, path, "question", question="股权交割是否完成？")
    assert closing["result"]["decision"] == "INSUFFICIENT"
    assert "交割完成凭证" in closing["result"]["reason"]
    assert "到账凭证" in answer["result"]["reason"]
    for question, code in (
        ("本季度的营业收入是多少？", "DOSSIER_QUESTION_SCOPE"),
        ("营业收入是否已经到账？", "DOSSIER_QUESTION_SCOPE"),
        ("800 万元股权转让款是否已经到账？", "DOSSIER_QUESTION_AMOUNT"),
    ):
        rejected = client.post(path + "/runs", json={"kind": "question", "question": question})
        assert rejected.status_code == 422, rejected.text
        assert rejected.json()["detail"]["code"] == code
    assert len(client.get(path).json()["runs"]) == 3


def test_dossier_preserves_review_and_replays_same_inputs_after_knowledge_release(
    workspace, monkeypatch
):
    _, _, client = workspace
    arrange_case(monkeypatch)
    monkeypatch.setenv("FINCOURT_ADMIN_TOKEN", "dossier-maintainer")
    path = open_case(client)
    alternate = open_case(client, "balanced")

    import_stage(client, "signing")
    signed = run(client, path, "review")
    assert signed["mode"] == "fixture"
    assert signed["result"]["decision"] == "SUPPORTED"
    assert signed["result"]["capacity"]["planned"]["value"] == "5 万吨/年"
    early = client.post(path + "/runs", json={"kind": "question", "question": "股权款到账了吗？"})
    assert early.status_code == 409

    import_stage(client, "termination")
    terminated = run(client, path, "review")
    assert terminated["result"]["decision"] == "REFUTED"
    assert terminated["snapshot"]["review"]["affected_weight_percent"] == 55
    assert run(client, alternate, "review")["snapshot"]["review"]["affected_weight_percent"] == 35
    assert terminated["result"]["transfer"] is None
    answer = run(client, path, "question", question="约定的 787.03 万元是否到账？")
    assert answer["result"]["decision"] == "INSUFFICIENT"
    assert answer["result"]["transfer"]["consideration"]["amount"]["value"] == "787.03"
    assert [span["page"] for span in answer["result"]["transfer"]["citations"]] == [2, 2, 3]
    patch = "/api/ontology-patches/" + answer["result"]["patch_id"]
    checks = client.post(patch + "/validate").json()
    assert checks["status"] == "READY_FOR_REVIEW", checks
    assert all(item["passed"] for item in checks["validation"]["checks"])
    assert client.post(patch + "/approve").status_code == 403
    headers = {"Authorization": "Bearer dossier-maintainer"}
    assert client.post(patch + "/approve", headers=headers).json()["status"] == "APPROVED"
    assert client.get(path).json()["patch"]["validation_stale"] is False
    import_stage(client, "clarification")
    stale_patch = client.get(path).json()["patch"]
    assert stale_patch["status"] == "APPROVED"
    assert stale_patch["validation_stale"] is True
    stale = client.post(patch + "/publish", headers=headers)
    assert stale.status_code == 409
    assert stale.json()["detail"]["code"] == "VALIDATION_STALE"
    assert client.post(patch + "/validate").json()["status"] == "READY_FOR_REVIEW"
    assert client.get(path).json()["patch"]["validation_stale"] is False
    assert client.post(patch + "/approve", headers=headers).json()["status"] == "APPROVED"
    published = client.post(patch + "/publish", headers=headers).json()
    assert published["status"] == "PUBLISHED"

    replayed = run(client, path, "replay", comparison_id=terminated["id"])
    assert replayed["snapshot"] == terminated["snapshot"]
    assert replayed["release_id"] == published["published_release"]
    assert replayed["release_id"] != terminated["release_id"]
    assert replayed["result"]["transfer"]["closing"]["status"] == "UNVERIFIED"
    assert replayed["result"]["transfer"]["payment"]["status"] == "UNVERIFIED"

    final = run(client, path, "review")
    assert final["result"]["clarification"]["speaker"] == "宁德时代"
    assert final["result"]["decision"] == "REFUTED"
    assert final["result"]["transfer"] == replayed["result"]["transfer"]
    historical = client.get(path + "/runs/" + signed["id"]).json()
    assert historical == signed
    assert client.get(alternate + "/runs/" + signed["id"]).status_code == 404
    report = client.get(path + "/runs/" + final["id"] + "/report")
    assert report.status_code == 200
    for marker in (
        "2022-09-07",
        final["release_id"],
        "787.03",
        "交割待核实",
        "到账待核实",
        "补充说明主体：宁德时代",
    ):
        assert marker in report.text


def test_dossier_checks_simulated_settlement_across_two_modalities(workspace, monkeypatch):
    _, _, client = workspace
    arrange_case(monkeypatch)
    path = open_case(client)
    other = open_case(client, "balanced")
    import_stage(client, "termination")
    question = "约定的 787.03 万元股权转让款是否已经到账？"
    before = run(client, path, "question", question=question)
    assert before["result"]["decision"] == "INSUFFICIENT"
    assert "settlement" not in before["snapshot"]
    ledger = (
        "announcement_id,transaction_id,amount_cny,event_date,status\n"
        "cninfo-1214539593,OTHER2022,17500,2022-09-08,INITIATED\n"
        "cninfo-1214539593,TEST2022,7870300,2022-09-08,INITIATED\n"
    ).encode()
    file = {"file": ("ledger.csv", ledger, "text/csv")}
    uploaded = client.post(path + "/assets/ledger", files=file)
    assert uploaded.status_code == 201, uploaded.text
    assert client.post(path + "/assets/ledger", files=file).json() == uploaded.json()
    pending = run(client, path, "question", question=question)
    assert pending["result"]["decision"] == "INSUFFICIENT"
    assert pending["result"]["settlement"]["evidence"][0]["row"] == 3

    text = (
        "DEMO RECEIPT\nANNOUNCEMENT ID: CNINFO-1214539593\n"
        "TRANSACTION ID: TEST2022\nAMOUNT CNY: 7870300.00\n"
        "EVENT DATE: 2022-09-09\nSTATUS: CREDITED"
    )
    monkeypatch.setattr(
        "fincourt.settlement.read_scan",
        lambda data: text if data == b"matching" else text.replace("TEST2022", "DIFFERENT"),
    )
    for scan in (b"mismatched", b"matching"):
        response = client.post(
            path + "/assets/receipt", files={"file": ("receipt.png", scan, "image/png")}
        )
        assert response.status_code == 201, response.text
        file_path = "/api/documents/" + response.json()["id"] + "/file"
        assert client.get(file_path).content == scan
        checked = run(client, path, "question", question=question)
        expected = "SUPPORTED" if scan == b"matching" else "INSUFFICIENT"
        assert checked["result"]["decision"] == expected

    settlement = checked["result"]["settlement"]
    assert settlement["status"] == "CREDITED"
    assert [item["modality"] for item in settlement["evidence"]] == ["ledger", "receipt"]
    assert checked["result"]["transfer"]["payment"]["status"] == "UNVERIFIED"
    earlier = run(client, path, "question", question=question, as_of="2022-09-08")
    assert earlier["result"]["decision"] == "INSUFFICIENT"
    assert run(client, other, "question", question=question)["result"]["decision"] == "INSUFFICIENT"
    assert client.get(path + "/runs/" + before["id"]).json() == before
    report = client.get(path + "/runs/" + checked["id"] + "/report")
    assert report.status_code == 200
    assert "模拟资料" in report.text and "TEST2022" in report.text


def test_live_dossier_requires_actual_tool_calls_and_source_bound_candidate(workspace, monkeypatch):
    config, engine, _ = workspace
    arrange_case(monkeypatch)
    monkeypatch.setenv("FINCOURT_NEXENT_BASE_URL", "https://nexent.example")
    monkeypatch.setenv("FINCOURT_NEXENT_API_TOKEN", "mock-wire-only")
    monkeypatch.setenv("FINCOURT_NEXENT_AGENT_NAME", "fincourt")
    monkeypatch.setenv("FINCOURT_NEXENT_DOSSIER_AGENT_NAME", "fincourt-dossier")
    monkeypatch.setenv("FINCOURT_NEXENT_RELEASE", "test")
    monkeypatch.setenv("FINCOURT_MCP_SECRET", "z" * 32)
    server = create_mcp(config, b"z" * 32, engine)
    invoked = []

    async def exchange(agent_config, run_id, query, context, response_model):
        async with create_connected_server_and_client_session(server) as session:
            citation_result = await session.call_tool(
                "query_dossier_evidence", {"context": context}
            )
            assert not citation_result.isError
            evidence = json.loads(citation_result.content[0].text)["evidence"]
            decision = "REFUTED"
            if "submit_transfer_candidate" in query:
                args = {
                    "context": context,
                    "consideration": "consideration",
                    "closing": "closing",
                    "payment": "payment",
                    "amount": {"value": "7870300", "unit": "yuan", "currency": "CNY"},
                }
                rejected = await session.call_tool(
                    "submit_transfer_candidate", {**args, "payment": "clarification"}
                )
                assert rejected.isError
                accepted = await session.call_tool("submit_transfer_candidate", args)
                assert not accepted.isError
                decision = "SUPPORTED" if "回答范围：约定对价" in query else "INSUFFICIENT"
            invoked.append(run_id)

            def wire(request):
                assert request.url.path == "/nb/v1/chat/run"
                assert json.loads(request.content)["metadata"]["fincourt_context"] == context
                assert json.loads(request.content)["agent_name"] == agent_config.agent
                answer = {
                    "decision": decision,
                    "evidence_ids": [span["id"] for span in evidence.values()],
                }
                event = json.dumps({"type": "final_answer", "content": json.dumps(answer)})
                return httpx.Response(
                    200, headers={"Content-Type": "text/event-stream"}, text=f"data: {event}\n\n"
                )

            return await request_submission(
                agent_config, run_id, query, context, response_model, httpx.MockTransport(wire)
            )

    monkeypatch.setattr("fincourt.dossier_execution.request_submission", exchange)
    with TestClient(
        create_app(Settings(config.database_url, config.storage_dir, "live"))
    ) as client:
        path = open_case(client)
        import_stage(client, "termination")
        terminated = run(client, path, "review")
        assert terminated["status"] == "SUCCEEDED", terminated
        result = run(client, path, "question", question="这笔款到账了吗？")
        assert result["status"] == "SUCCEEDED", result
        assert result["mode"] == "live"
        assert result["result"]["execution_config"] == "Nexent/test:fincourt-dossier"
        assert {item["tool"] for item in result["tool_calls"]} == {
            "query_dossier_evidence",
            "submit_transfer_candidate",
        }
        monkeypatch.delenv("FINCOURT_NEXENT_DOSSIER_AGENT_NAME")
        price = run(client, path, "question", question="约定对价是多少？")
        assert price["status"] == "SUCCEEDED", price
        assert price["result"]["decision"] == "SUPPORTED"
        assert price["result"]["execution_config"] == "Nexent/test:fincourt"
        assert invoked == [terminated["id"], result["id"], price["id"]]

        async def no_tools(*args):
            model = args[-1]
            return model(decision="INSUFFICIENT", evidence_ids=["invented"])

        monkeypatch.setattr("fincourt.dossier_execution.request_submission", no_tools)
        failed = run(client, path, "question", question="转让价已支付？")
        assert failed["status"] == "FAILED"
        assert failed["result"]["code"] == "NEXENT_VALIDATION"
        monkeypatch.delenv("FINCOURT_NEXENT_API_TOKEN")
        unavailable = client.post(path + "/runs", json={"kind": "review"})
        assert unavailable.status_code == 503
        assert unavailable.json()["detail"]["code"] == "NEXENT_CONFIGURATION_MISSING"
