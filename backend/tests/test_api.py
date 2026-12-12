"""Pruebas del flujo principal (criterios de aceptación de la sección 10)."""
import datetime as dt
import io
import os
import sys
from pathlib import Path

import pytest

os.environ.setdefault("STORAGE_MODE", "memory")
os.environ.setdefault("LLM_MODE", "fallback")
os.environ["LOCAL_UPLOAD_DIR"] = "/tmp/teamflow-test-uploads"
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402

from app import main, store  # noqa: E402
from app.agents import guardian, scout  # noqa: E402

SAMPLE = """Asunto: Solicitud de propuesta para NovaTech Solutions
Fecha de emisión: 7 de diciembre de 2026
Necesitamos una propuesta comercial para implementar el servicio de soporte técnico. La propuesta debe incluir alcance, cronograma y costos. También necesitamos una cotización para 30 licencias. El equipo solicita recibir la propuesta el viernes 18 de diciembre de 2026. Antes de enviarla, el área técnica debe confirmar las especificaciones."""


@pytest.fixture()
def client():
    store.reset_repos()
    main._seeded.clear()
    return TestClient(main.app)


def _pdf_bytes(text: str) -> bytes:
    from reportlab.lib.pagesizes import letter
    from reportlab.pdfgen import canvas

    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=letter)
    y = 740
    import textwrap
    for para in text.split("\n"):
        for line in textwrap.wrap(para, 90):
            c.drawString(50, y, line)
            y -= 16
    c.save()
    return buf.getvalue()


def _analyze_text(client, text=SAMPLE):
    doc = client.post("/documents/text", json={"project_id": "proj-01", "title": "solicitud", "text": text}).json()
    res = client.post(f"/documents/{doc['id']}/analyze")
    assert res.status_code == 200, res.text
    return res.json()


def test_health(client):
    assert client.get("/health").json()["status"] == "ok"


def test_seed_and_projects(client):
    projects = client.get("/projects").json()
    assert projects[0]["id"] == "proj-01"
    created = client.post("/projects", json={"name": "Nuevo", "description": "x"})
    assert created.status_code == 201
    assert len(client.get("/projects").json()) == 2


def test_extraction_evidence_and_dates(client):
    out = _analyze_text(client)
    props = out["proposals"]
    titles = [p["title"].lower() for p in props]
    assert any("propuesta comercial" in t for t in titles)
    assert any("30 licencias" in t for t in titles)
    assert any("especificaciones" in t for t in titles)
    for p in props:
        assert p["status"] == "PENDING_APPROVAL"
        assert p["evidence"] and p["evidence_verified"]
        assert p["source_filename"] == "solicitud.txt"
    dated = [p for p in props if p["due_date"]]
    assert [p["due_date"] for p in dated] == ["2026-12-18"]
    # La propuesta depende de confirmar especificaciones y va después en el orden.
    proposal = next(p for p in props if "propuesta comercial" in p["title"].lower())
    spec = next(p for p in props if "especificaciones" in p["title"].lower())
    assert spec["id"] in proposal["depends_on"]
    assert spec["execution_order"] < proposal["execution_order"]
    assert out["document"]["status"] == "ANALYZED"


def test_no_invented_dates(client):
    text = SAMPLE.replace("Fecha de emisión: 7 de diciembre de 2026\n", "").replace(" 18 de diciembre de 2026", "")
    props = _analyze_text(client, text)["proposals"]
    assert all(p["due_date"] is None for p in props)


def test_approve_reject_board_persistence(client):
    props = _analyze_text(client)["proposals"]
    a, b = props[0], props[1]
    r = client.post(f"/proposals/{a['id']}/approve")
    assert r.status_code == 200
    task = r.json()["task"]
    assert task["status"] == "TODO"
    assert client.post(f"/proposals/{a['id']}/approve").status_code == 409

    r = client.post(f"/proposals/{b['id']}/reject", json={"reason": "No aplica"})
    assert r.json()["status"] == "REJECTED"
    tasks = client.get("/projects/proj-01/tasks").json()
    assert [t["id"] for t in tasks] == [task["id"]]

    moved = client.patch(f"/tasks/{task['id']}", json={"status": "IN_PROGRESS"}).json()
    assert moved["status"] == "IN_PROGRESS"
    events = client.get("/projects/proj-01/events").json()
    actions = {e["action"] for e in events}
    assert {"DOCUMENT_ANALYZED", "PROPOSAL_APPROVED", "PROPOSAL_REJECTED", "TASK_UPDATED"} <= actions
    assert all(e["actor"] for e in events)


def test_edit_proposal(client):
    p = _analyze_text(client)["proposals"][0]
    r = client.patch(f"/proposals/{p['id']}", json={"title": "Título editado", "due_date": "2026-12-20", "priority": "HIGH"})
    assert r.status_code == 200
    body = r.json()
    assert body["title"] == "Título editado" and body["edited"] and body["original"]["title"] == p["title"]
    assert client.patch(f"/proposals/{p['id']}", json={"due_date": "mañana"}).status_code == 422


def test_pdf_upload_flow(client):
    pres = client.post("/documents/presign", json={
        "project_id": "proj-01", "filename": "novatech.pdf", "content_type": "application/pdf", "size": 2000,
    }).json()
    doc_id = pres["document"]["id"]
    up = client.post(pres["upload"]["url"], files={"file": ("novatech.pdf", _pdf_bytes(SAMPLE), "application/pdf")})
    assert up.status_code == 200
    out = client.post(f"/documents/{doc_id}/analyze").json()
    assert len(out["proposals"]) == 3


def test_rejects_bad_files(client):
    r = client.post("/documents/presign", json={"project_id": "proj-01", "filename": "a.exe",
                                                "content_type": "application/x-msdownload", "size": 10})
    assert r.status_code == 415
    pres = client.post("/documents/presign", json={"project_id": "proj-01", "filename": "scan.pdf",
                                                   "content_type": "application/pdf", "size": 10}).json()
    client.post(pres["upload"]["url"], files={"file": ("scan.pdf", b"not a pdf", "application/pdf")})
    r = client.post(f"/documents/{pres['document']['id']}/analyze")
    assert r.status_code == 422


def test_bedrock_failure_offers_fallback(client, monkeypatch):
    def boom(*a, **k):
        raise scout.BedrockUnavailable("timeout")
    monkeypatch.setattr(scout, "run_bedrock", boom)
    doc = client.post("/documents/text", json={"project_id": "proj-01", "text": SAMPLE}).json()
    r = client.post(f"/documents/{doc['id']}/analyze?engine=bedrock")
    assert r.status_code == 502 and r.json()["can_fallback"]
    r = client.post(f"/documents/{doc['id']}/analyze?engine=fallback")
    assert r.status_code == 200


def test_bedrock_tool_use_is_parsed_and_verified(client, monkeypatch):
    class FakeClient:
        def converse(self, **req):
            assert req["toolConfig"]["tools"][0]["toolSpec"]["name"] == "registrar_analisis"
            return {"output": {"message": {"content": [{"toolUse": {"input": {
                "summary": "Solicitud", "reference_date": "2026-12-07",
                "tasks": [
                    {"ref": "T1", "title": "Preparar propuesta comercial", "evidence": "Necesitamos una propuesta comercial para implementar el servicio de soporte técnico.",
                     "due_date": "2026-12-18", "due_date_text": "viernes 18 de diciembre de 2026", "priority": "HIGH",
                     "suggested_role": "Comercial", "depends_on": ["T2"], "confidence": 0.9},
                    {"ref": "T2", "title": "Confirmar especificaciones técnicas", "evidence": "el área técnica debe confirmar las especificaciones",
                     "due_date": None, "priority": "HIGH", "suggested_role": "Técnico", "depends_on": [], "confidence": 0.8},
                    {"ref": "T3", "title": "Tarea inventada", "evidence": "Esto no está en el documento",
                     "due_date": "2026-12-01", "due_date_text": "1 de diciembre", "priority": "LOW", "depends_on": ["T9"], "confidence": 0.9},
                ],
                "missing_information": [],
            }}}]}}, "usage": {"inputTokens": 100, "outputTokens": 50}}

    import boto3
    monkeypatch.setattr(boto3, "client", lambda *a, **k: FakeClient())
    doc = client.post("/documents/text", json={"project_id": "proj-01", "text": SAMPLE}).json()
    out = client.post(f"/documents/{doc['id']}/analyze?engine=bedrock").json()
    props = {p["ref"]: p for p in out["proposals"]}
    assert props["T1"]["due_date"] == "2026-12-18" and props["T1"]["evidence_verified"]
    assert props["T3"]["evidence_verified"] is False and props["T3"]["due_date"] is None
    assert props["T3"]["depends_on"] == []
    assert props["T1"]["depends_on"] == [props["T2"]["id"]]
    assert out["document"]["analysis"]["engine"] == "bedrock"


def test_guardian_risks_have_evidence():
    proposals = [
        {"id": "p1", "title": "Enviar propuesta", "due_date": "2026-12-18", "status": "APPROVED", "depends_on": ["p2"], "evidence": "recibir la propuesta el viernes"},
        {"id": "p2", "title": "Confirmar especificaciones", "due_date": None, "status": "APPROVED", "depends_on": [], "evidence": "debe confirmar"},
    ]
    tasks = [
        {"id": "t1", "proposal_id": "p1", "title": "Enviar propuesta", "due_date": "2026-12-18", "status": "TODO"},
        {"id": "t2", "proposal_id": "p2", "title": "Confirmar especificaciones", "due_date": None, "status": "BLOCKED"},
    ]
    risks = guardian.review(proposals, tasks, today=dt.date(2026, 12, 12))
    types = {r["type"] for r in risks}
    assert "DEPENDENCY_BLOCKED" in types and "BLOCKED" in types
    for r in risks:
        assert r["affected"] and r["reason"] and r["recommendation"]
    # Sin fecha ni estado que lo demuestre, no hay retraso.
    assert "OVERDUE" not in types
    late = guardian.review(proposals, tasks, today=dt.date(2026, 12, 20))
    assert "OVERDUE" in {r["type"] for r in late}


def test_access_code(client, monkeypatch):
    monkeypatch.setattr(main, "settings", main.settings.__class__(demo_access_code="secreto"))
    assert client.get("/projects").status_code == 401
    assert client.get("/projects", headers={"X-Demo-Key": "secreto"}).status_code == 200
    assert client.get("/session", headers={"X-Demo-Key": "x"}).json() == {"auth_required": True, "valid": False}
