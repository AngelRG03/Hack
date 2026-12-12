"""TEAMFLOW AI — API (FastAPI). Corre en AWS Lambda vía Mangum (ver handler.py)."""
from __future__ import annotations

import datetime as dt
import logging
import secrets
import time
from typing import Optional

from fastapi import Depends, FastAPI, File, Header, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .agents import guardian, planner, scout
from .config import settings
from .files import ALLOWED_TYPES, get_storage, safe_filename
from .pdf_text import NeedsOCR, UnreadableDocument, extract_text
from .schemas import (PresignIn, ProjectIn, ProposalPatch, RejectIn, TaskPatch,
                      TextDocumentIn)
from .store import ConflictError, Repo, get_repo, new_id, now_iso

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("teamflow")

app = FastAPI(title="TEAMFLOW AI API", version="1.0.0",
              description="Convierte solicitudes no estructuradas en tareas trazables con aprobación humana.")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.cors_origins.split(",")],
    allow_methods=["*"],
    allow_headers=["*"],
)

DEMO_USERS = [
    {"id": "user-01", "name": "Ana Torres", "email": "ana@novatech.demo", "role": "Gerencia"},
    {"id": "user-02", "name": "Luis Méndez", "email": "luis@novatech.demo", "role": "Comercial"},
    {"id": "user-03", "name": "Sofía Ramírez", "email": "sofia@novatech.demo", "role": "Técnico"},
    {"id": "user-04", "name": "Carlos Ruiz", "email": "carlos@novatech.demo", "role": "Finanzas"},
]
_seeded: set[str] = set()


# --------------------------------------------------------------- utilidades

def seed(repo: Repo) -> None:
    if repo.tenant_id in _seeded or not settings.seed_demo:
        return
    if repo.get("PROFILE") is None:
        repo.put("PROFILE", {"id": repo.tenant_id, "name": "NovaTech Solutions (demo)", "created_at": now_iso()})
        for u in DEMO_USERS:
            repo.put(f"USER#{u['id']}", u)
        repo.put("PROJECT#proj-01", {
            "id": "proj-01", "name": "NovaTech — Soporte técnico",
            "description": "Solicitudes del cliente NovaTech para el servicio de soporte técnico.",
            "status": "ACTIVE", "created_at": now_iso(),
        })
    _seeded.add(repo.tenant_id)


def ctx(x_demo_key: Optional[str] = Header(default=None), x_user: Optional[str] = Header(default=None)) -> dict:
    """Contexto de la petición: valida el código de acceso de la demo y resuelve el usuario."""
    if settings.demo_access_code and not secrets.compare_digest(x_demo_key or "", settings.demo_access_code):
        raise HTTPException(401, "Código de acceso inválido.")
    repo = get_repo(settings.tenant_id)
    seed(repo)
    user = repo.get(f"USER#{x_user}") if x_user else None
    if user is None:
        user = repo.get("USER#user-01") or DEMO_USERS[0]
    return {"repo": repo, "user": user}


def log_event(repo: Repo, user: dict, action: str, entity_id: str, project_id: Optional[str], details: dict) -> dict:
    ts = dt.datetime.now(dt.timezone.utc).isoformat(timespec="microseconds")
    eid = new_id("event")
    return repo.put(f"EVENT#{ts}#{eid}", {
        "id": eid, "actor": user.get("name"), "actor_id": user.get("id"), "action": action,
        "entity_id": entity_id, "project_id": project_id, "timestamp": ts, "details": details,
    })


def get_or_404(repo: Repo, prefix: str, item_id: str, label: str) -> dict:
    item = repo.get(f"{prefix}#{item_id}")
    if item is None:
        raise HTTPException(404, f"{label} no encontrado: {item_id}")
    return item


def clean(item: dict) -> dict:
    return {k: v for k, v in item.items() if k not in {"PK", "SK", "text"}}


def for_project(repo: Repo, prefix: str, project_id: str) -> list[dict]:
    return [clean(i) for i in repo.list(prefix) if i.get("project_id") == project_id]


@app.exception_handler(ConflictError)
async def _conflict(_: Request, exc: ConflictError):
    return JSONResponse(status_code=409, content={"detail": "El registro cambió de estado; recarga la página."})


# ------------------------------------------------------------------ sistema

@app.get("/health")
def health():
    return {"status": "ok", "service": "teamflow-api", "time": now_iso()}


@app.get("/config")
def config(c=Depends(ctx)):
    return {
        "tenant_id": settings.tenant_id,
        "llm_mode": settings.llm_mode,
        "bedrock_model_id": settings.bedrock_model_id if settings.llm_mode == "bedrock" else None,
        "storage_mode": settings.storage_mode,
        "auth_required": bool(settings.demo_access_code),
        "max_upload_bytes": settings.max_upload_bytes,
        "user": c["user"],
    }


@app.get("/users")
def users(c=Depends(ctx)):
    return [clean(u) for u in c["repo"].list("USER#")]


@app.get("/session")
def session(x_demo_key: Optional[str] = Header(default=None)):
    """Permite a la pantalla de inicio validar el código antes de entrar."""
    required = bool(settings.demo_access_code)
    ok = not required or secrets.compare_digest(x_demo_key or "", settings.demo_access_code)
    return {"auth_required": required, "valid": ok}


# ---------------------------------------------------------------- proyectos

@app.post("/projects", status_code=201)
def create_project(body: ProjectIn, c=Depends(ctx)):
    pid = new_id("proj")
    item = c["repo"].put(f"PROJECT#{pid}", {
        "id": pid, "name": body.name, "description": body.description, "status": "ACTIVE", "created_at": now_iso(),
    })
    log_event(c["repo"], c["user"], "PROJECT_CREATED", pid, pid, {"name": body.name})
    return clean(item)


@app.get("/projects")
def list_projects(c=Depends(ctx)):
    repo = c["repo"]
    projects = [clean(p) for p in repo.list("PROJECT#")]
    tasks = repo.list("TASK#")
    proposals = repo.list("PROPOSAL#")
    for p in projects:
        p["open_tasks"] = sum(1 for t in tasks if t.get("project_id") == p["id"] and t.get("status") != "DONE")
        p["pending_proposals"] = sum(1 for x in proposals if x.get("project_id") == p["id"] and x.get("status") == "PENDING_APPROVAL")
    return sorted(projects, key=lambda p: p.get("created_at", ""))


@app.get("/projects/{project_id}")
def get_project(project_id: str, c=Depends(ctx)):
    return clean(get_or_404(c["repo"], "PROJECT", project_id, "Proyecto"))


# --------------------------------------------------------------- documentos

@app.post("/documents/presign", status_code=201)
def presign(body: PresignIn, c=Depends(ctx)):
    repo = c["repo"]
    get_or_404(repo, "PROJECT", body.project_id, "Proyecto")
    if body.content_type not in ALLOWED_TYPES:
        raise HTTPException(415, "Solo se aceptan PDF digitales o archivos .txt.")
    if body.size > settings.max_upload_bytes:
        raise HTTPException(413, f"El archivo supera el límite de {settings.max_upload_bytes // (1024 * 1024)} MB.")
    doc_id = new_id("doc")
    filename = safe_filename(body.filename)
    key = f"{repo.tenant_id}/{body.project_id}/{doc_id}{ALLOWED_TYPES[body.content_type]}"
    upload = get_storage().presign_upload(key, body.content_type, settings.max_upload_bytes, doc_id)
    doc = repo.put(f"DOC#{doc_id}", {
        "id": doc_id, "project_id": body.project_id, "filename": filename, "s3_key": key,
        "content_type": body.content_type, "size": body.size, "source": "upload",
        "status": "UPLOADING", "uploaded_at": now_iso(), "uploaded_by": c["user"]["name"],
    })
    return {"document": clean(doc), "upload": upload}


@app.post("/local-upload/{doc_id}", include_in_schema=False)
async def local_upload(doc_id: str, file: UploadFile = File(...), c=Depends(ctx)):
    """Solo en modo local: sustituye a la carga directa a S3."""
    if settings.storage_mode == "dynamodb":
        raise HTTPException(404, "No disponible")
    doc = get_or_404(c["repo"], "DOC", doc_id, "Documento")
    data = await file.read()
    if len(data) > settings.max_upload_bytes:
        raise HTTPException(413, "Archivo demasiado grande")
    get_storage().put_bytes(doc["s3_key"], data, doc["content_type"])
    return {"ok": True}


@app.post("/documents/text", status_code=201)
def create_text_document(body: TextDocumentIn, c=Depends(ctx)):
    repo = c["repo"]
    get_or_404(repo, "PROJECT", body.project_id, "Proyecto")
    data = body.text.encode("utf-8")
    if len(data) > settings.max_upload_bytes:
        raise HTTPException(413, "El texto es demasiado largo.")
    doc_id = new_id("doc")
    key = f"{repo.tenant_id}/{body.project_id}/{doc_id}.txt"
    get_storage().put_bytes(key, data, "text/plain")
    filename = safe_filename(body.title or "Texto pegado")
    if not filename.lower().endswith(".txt"):
        filename += ".txt"
    doc = repo.put(f"DOC#{doc_id}", {
        "id": doc_id, "project_id": body.project_id, "filename": filename, "s3_key": key,
        "content_type": "text/plain", "size": len(data), "source": "text",
        "status": "UPLOADED", "uploaded_at": now_iso(), "uploaded_by": c["user"]["name"],
    })
    log_event(repo, c["user"], "DOCUMENT_UPLOADED", doc_id, body.project_id, {"filename": filename})
    return clean(doc)


@app.get("/projects/{project_id}/documents")
def list_documents(project_id: str, c=Depends(ctx)):
    docs = for_project(c["repo"], "DOC#", project_id)
    return sorted(docs, key=lambda d: d.get("uploaded_at", ""), reverse=True)


@app.get("/documents/{document_id}")
def get_document(document_id: str, c=Depends(ctx)):
    doc = clean(get_or_404(c["repo"], "DOC", document_id, "Documento"))
    doc["download_url"] = get_storage().download_url(doc["s3_key"], doc["filename"]) if doc.get("status") != "UPLOADING" else ""
    return doc


@app.post("/documents/{document_id}/analyze")
def analyze_document(document_id: str, engine: Optional[str] = Query(default=None, pattern="^(bedrock|fallback)$"),
                     c=Depends(ctx)):
    repo, user = c["repo"], c["user"]
    doc = get_or_404(repo, "DOC", document_id, "Documento")
    project = get_or_404(repo, "PROJECT", doc["project_id"], "Proyecto")
    if doc.get("status") == "ANALYZED":
        raise HTTPException(409, "Este documento ya fue analizado. Sus propuestas están en Aprobaciones.")

    storage = get_storage()
    if doc.get("status") == "UPLOADING":
        size = storage.size(doc["s3_key"])
        if size is None:
            raise HTTPException(409, "El archivo aún no termina de subirse.")
        if size > settings.max_upload_bytes:
            repo.update(f"DOC#{document_id}", {"status": "FAILED", "error": "Archivo demasiado grande."})
            raise HTTPException(413, "Archivo demasiado grande.")
        repo.update(f"DOC#{document_id}", {"status": "UPLOADED", "size": size})
        log_event(repo, user, "DOCUMENT_UPLOADED", document_id, doc["project_id"], {"filename": doc["filename"]})

    # 1) Extraer texto
    try:
        text = extract_text(storage.get_bytes(doc["s3_key"]), doc["content_type"])
    except NeedsOCR as exc:
        repo.update(f"DOC#{document_id}", {"status": "NEEDS_OCR", "error": str(exc)})
        raise HTTPException(422, str(exc))
    except UnreadableDocument as exc:
        repo.update(f"DOC#{document_id}", {"status": "FAILED", "error": str(exc)})
        raise HTTPException(422, str(exc))
    truncated = len(text) > settings.max_text_chars
    text = text[: settings.max_text_chars]

    # 2) SCOUT (Bedrock o respaldo) + verificación contra el texto
    chosen = engine or settings.llm_mode
    try:
        result, meta = scout.analyze(text, project, doc["filename"], chosen)
    except scout.BedrockUnavailable as exc:
        repo.update(f"DOC#{document_id}", {"status": "UPLOADED", "error": str(exc)})
        log_event(repo, user, "ANALYSIS_FAILED", document_id, doc["project_id"], {"error": str(exc)[:300]})
        return JSONResponse(status_code=502, content={
            "detail": "Amazon Bedrock no respondió o devolvió un formato inválido.",
            "error": str(exc)[:500], "can_fallback": True,
        })

    # 3) PLANNER
    plans, planner_notes = planner.plan(result.tasks)

    # 4) Guardar propuestas con estado PENDING_APPROVAL
    ref_to_id = {t.ref: new_id("prop") for t in result.tasks}
    created = []
    for task, plan in zip(result.tasks, plans):
        pid = ref_to_id[task.ref]
        item = repo.put(f"PROPOSAL#{pid}", {
            "id": pid, "project_id": doc["project_id"], "source_doc_id": document_id,
            "source_filename": doc["filename"], "ref": task.ref,
            "title": task.title, "description": task.description,
            "due_date": task.due_date, "due_date_text": task.due_date_text,
            "priority": task.priority, "suggested_role": plan["suggested_role"],
            "role_reason": plan["role_reason"], "evidence": task.evidence,
            "evidence_verified": bool(task.evidence_verified), "confidence": round(task.confidence, 2),
            "depends_on": [ref_to_id[r] for r in plan["depends_on_refs"]],
            "dependency_reason": plan["dependency_reason"], "execution_order": plan["execution_order"],
            "engine": meta["engine"], "status": "PENDING_APPROVAL", "created_at": now_iso(),
        })
        created.append(clean(item))

    analysis = {
        "status": "ANALYZED", "summary": result.summary, "reference_date": result.reference_date,
        "missing_information": result.missing_information, "proposals_count": len(created),
        "text_chars": len(text), "truncated": truncated, "analysis": meta,
        "planner_notes": planner_notes, "analyzed_at": now_iso(), "error": None,
    }
    doc = repo.update(f"DOC#{document_id}", analysis)
    log_event(repo, user, "DOCUMENT_ANALYZED", document_id, doc["project_id"],
              {"filename": doc["filename"], "engine": meta["engine"], "proposals": len(created),
               "latency_ms": meta.get("latency_ms")})
    for p in created:
        log_event(repo, user, "PROPOSAL_CREATED", p["id"], doc["project_id"], {"title": p["title"], "source": doc["filename"]})

    return {"document": clean(doc), "proposals": sorted(created, key=lambda p: p["execution_order"])}


# --------------------------------------------------------------- propuestas

@app.get("/projects/{project_id}/proposals")
def list_proposals(project_id: str, status: Optional[str] = None, c=Depends(ctx)):
    items = for_project(c["repo"], "PROPOSAL#", project_id)
    if status:
        items = [p for p in items if p.get("status") == status]
    return sorted(items, key=lambda p: (p.get("created_at", ""), p.get("execution_order", 0)))


@app.patch("/proposals/{proposal_id}")
def edit_proposal(proposal_id: str, body: ProposalPatch, c=Depends(ctx)):
    repo = c["repo"]
    prop = get_or_404(repo, "PROPOSAL", proposal_id, "Propuesta")
    if prop["status"] != "PENDING_APPROVAL":
        raise HTTPException(409, "Solo se pueden editar propuestas pendientes.")
    changes = body.model_dump(exclude_unset=True)
    changes = {k: v for k, v in changes.items() if prop.get(k) != v}
    if not changes:
        return clean(prop)
    fields = dict(changes)
    if not prop.get("original"):
        fields["original"] = {k: prop.get(k) for k in ("title", "description", "due_date", "priority", "suggested_role")}
    fields["edited"] = True
    fields["edited_by"] = c["user"]["name"]
    fields["edited_at"] = now_iso()
    updated = repo.update(f"PROPOSAL#{proposal_id}", fields, expected={"status": "PENDING_APPROVAL"})
    log_event(repo, c["user"], "PROPOSAL_EDITED", proposal_id, prop["project_id"],
              {"title": updated["title"], "changes": {k: {"from": prop.get(k), "to": v} for k, v in changes.items()}})
    return clean(updated)


@app.post("/proposals/{proposal_id}/approve")
def approve_proposal(proposal_id: str, c=Depends(ctx)):
    repo, user = c["repo"], c["user"]
    prop = get_or_404(repo, "PROPOSAL", proposal_id, "Propuesta")
    if prop["status"] != "PENDING_APPROVAL":
        raise HTTPException(409, f"La propuesta ya está {prop['status']}.")
    task_id = new_id("task")
    decided_at = now_iso()
    updated = repo.update(f"PROPOSAL#{proposal_id}",
                          {"status": "APPROVED", "decided_by": user["name"], "decided_at": decided_at, "task_id": task_id},
                          expected={"status": "PENDING_APPROVAL"})
    task = repo.put(f"TASK#{task_id}", {
        "id": task_id, "project_id": prop["project_id"], "proposal_id": proposal_id,
        "title": prop["title"], "description": prop.get("description", ""),
        "assignee": None, "role": prop.get("suggested_role"), "due_date": prop.get("due_date"),
        "priority": prop.get("priority", "MEDIUM"), "status": "TODO",
        "evidence": prop.get("evidence", ""), "source_filename": prop.get("source_filename", ""),
        "depends_on_proposals": prop.get("depends_on", []), "created_at": decided_at, "approved_by": user["name"],
    })
    log_event(repo, user, "PROPOSAL_APPROVED", proposal_id, prop["project_id"], {"title": prop["title"], "task_id": task_id})
    return {"proposal": clean(updated), "task": clean(task)}


@app.post("/proposals/{proposal_id}/reject")
def reject_proposal(proposal_id: str, body: Optional[RejectIn] = None, c=Depends(ctx)):
    repo, user = c["repo"], c["user"]
    body = body or RejectIn()
    prop = get_or_404(repo, "PROPOSAL", proposal_id, "Propuesta")
    if prop["status"] != "PENDING_APPROVAL":
        raise HTTPException(409, f"La propuesta ya está {prop['status']}.")
    updated = repo.update(f"PROPOSAL#{proposal_id}",
                          {"status": "REJECTED", "decided_by": user["name"], "decided_at": now_iso(),
                           "reject_reason": body.reason},
                          expected={"status": "PENDING_APPROVAL"})
    log_event(repo, user, "PROPOSAL_REJECTED", proposal_id, prop["project_id"], {"title": prop["title"], "reason": body.reason})
    return clean(updated)


# ------------------------------------------------------------------- tareas

def _with_dependencies(tasks: list[dict], proposals: list[dict]) -> list[dict]:
    by_prop = {p["id"]: p for p in proposals}
    task_by_prop = {t.get("proposal_id"): t for t in tasks}
    for t in tasks:
        deps = []
        for pid in t.get("depends_on_proposals", []):
            dep_task = task_by_prop.get(pid)
            prop = by_prop.get(pid, {})
            deps.append({
                "proposal_id": pid, "task_id": dep_task["id"] if dep_task else None,
                "title": dep_task["title"] if dep_task else prop.get("title", ""),
                "status": dep_task["status"] if dep_task else prop.get("status", ""),
            })
        t["dependencies"] = deps
    return tasks


@app.get("/projects/{project_id}/tasks")
def list_tasks(project_id: str, c=Depends(ctx)):
    repo = c["repo"]
    tasks = for_project(repo, "TASK#", project_id)
    proposals = for_project(repo, "PROPOSAL#", project_id)
    return sorted(_with_dependencies(tasks, proposals), key=lambda t: (t.get("due_date") or "9999", t.get("created_at", "")))


@app.patch("/tasks/{task_id}")
def update_task(task_id: str, body: TaskPatch, c=Depends(ctx)):
    repo = c["repo"]
    task = get_or_404(repo, "TASK", task_id, "Tarea")
    changes = {k: v for k, v in body.model_dump(exclude_unset=True).items() if task.get(k) != v}
    if not changes:
        return clean(task)
    changes["updated_at"] = now_iso()
    updated = repo.update(f"TASK#{task_id}", changes)
    log_event(repo, c["user"], "TASK_UPDATED", task_id, task["project_id"],
              {"title": task["title"], "changes": {k: {"from": task.get(k), "to": v}
                                                    for k, v in changes.items() if k != "updated_at"}})
    return clean(updated)


# ------------------------------------------------------- resumen y actividad

@app.get("/projects/{project_id}/summary")
def project_summary(project_id: str, c=Depends(ctx)):
    repo = c["repo"]
    project = clean(get_or_404(repo, "PROJECT", project_id, "Proyecto"))
    proposals = for_project(repo, "PROPOSAL#", project_id)
    tasks = for_project(repo, "TASK#", project_id)
    docs = for_project(repo, "DOC#", project_id)
    started = time.time()
    risks = guardian.review(proposals, tasks, docs)
    by_status = {s: sum(1 for t in tasks if t.get("status") == s) for s in ("TODO", "IN_PROGRESS", "BLOCKED", "DONE")}
    events = [clean(e) for e in repo.list("EVENT#") if e.get("project_id") == project_id]
    return {
        "project": project,
        "counts": {
            "documents": len(docs),
            "documents_analyzed": sum(1 for d in docs if d.get("status") == "ANALYZED"),
            "proposals_pending": sum(1 for p in proposals if p.get("status") == "PENDING_APPROVAL"),
            "proposals_approved": sum(1 for p in proposals if p.get("status") == "APPROVED"),
            "proposals_rejected": sum(1 for p in proposals if p.get("status") == "REJECTED"),
            "tasks_open": sum(v for k, v in by_status.items() if k != "DONE"),
            "tasks_by_status": by_status,
            "risks": len(risks),
            "risks_high": sum(1 for r in risks if r["severity"] == "HIGH"),
        },
        "risks": risks,
        "guardian_ms": int((time.time() - started) * 1000),
        "recent_activity": sorted(events, key=lambda e: e["timestamp"], reverse=True)[:8],
    }


@app.get("/projects/{project_id}/events")
def list_events(project_id: str, limit: int = Query(default=100, le=500), c=Depends(ctx)):
    events = [clean(e) for e in c["repo"].list("EVENT#") if e.get("project_id") == project_id]
    return sorted(events, key=lambda e: e["timestamp"], reverse=True)[:limit]
