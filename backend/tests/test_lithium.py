from fincourt import lithium


def offline_case(monkeypatch):
    case = lithium.load_case()
    for entry in case["documents"]:
        entry["metadata"]["source_kind"] = "SIMULATED"
        entry["text"] = "Cover\f" + entry["quote"]
    monkeypatch.setattr(lithium, "load_case", lambda: case)
    return case


def test_lithium_relationship_change_preserves_replay_and_citations(workspace, monkeypatch):
    _, _, client = workspace
    offline_case(monkeypatch)
    assert client.get("/api/lithium-case").json()["next_stage"] == "signing"

    signed = client.post("/api/lithium-case/signing").json()["result"]
    assert signed["review"]["decision"] == "SUPPORTED"
    assert signed["affected_weight_percent"] == 0

    terminated = client.post("/api/lithium-case/termination").json()
    result = terminated["result"]
    assert result["relationship_state"] == "TERMINATED"
    assert result["review"]["decision"] == "REFUTED"
    assert result["review"]["previous_decision"] == "SUPPORTED"
    assert result["affected_weight_percent"] == 55
    assert [holding["code"] for holding in result["holdings"] if holding["related"]] == [
        "002756",
        "300750",
    ]
    assert client.post("/api/lithium-case/termination").json() == terminated

    clarified = client.post("/api/lithium-case/clarification").json()
    assert clarified["next_stage"] is None
    assert len(clarified["history"]) == 3
    assert clarified["result"]["events"][-1]["event_type"] == "CLARIFICATION"
    assert clarified["result"]["relationship_state"] == "TERMINATED"
    assert clarified["result"]["review"] == result["review"]

    historical = client.get("/api/lithium-case?as_of=2022-01-27").json()["result"]
    assert historical == signed
    pre_termination = client.get("/api/lithium-case?as_of=2022-09-05").json()["result"]
    assert [event["event_type"] for event in pre_termination["events"]] == ["SIGNED"]
    assert pre_termination["review"]["decision"] == "SUPPORTED"
    before = client.get("/api/lithium-case?as_of=2022-01-26").json()["result"]
    assert before["review"]["decision"] == "INSUFFICIENT"
    assert before["events"] == []

    for event in clarified["result"]["events"]:
        span = event["citation"]
        page = client.get(
            f"/api/documents/{span['document_id']}/pages/{span['page']}",
            params={"version": span["parse_version"]},
        ).json()
        assert page["text"][span["start"] : span["end"]] == span["text"]


def test_lithium_import_rolls_back_when_a_citation_does_not_match(workspace, monkeypatch):
    _, _, client = workspace
    case = offline_case(monkeypatch)
    case["documents"][1]["quote"] = "Invalid citation"

    failed = client.post("/api/lithium-case/termination")
    assert failed.status_code == 422
    assert failed.json()["detail"]["code"] == "INVALID_CITATION"
    assert client.get("/api/documents").json() == []
    assert client.get("/api/lithium-case").json()["history"] == []
