"""GUARDIAN — riesgos y conflictos (módulo determinista y explicable).

Revisa propuestas y tareas de un proyecto. Solo declara un riesgo cuando hay
una fecha, un estado o una dependencia que lo demuestra, y cada riesgo indica
las tareas involucradas, el motivo, la evidencia y una recomendación.
"""
from __future__ import annotations

import datetime as dt
import hashlib
from typing import Optional

from . import dates

SEVERITY_RANK = {"HIGH": 0, "MEDIUM": 1, "LOW": 2}
CLOSED = {"DONE", "REJECTED"}


def _items(proposals: list[dict], tasks: list[dict]) -> dict[str, dict]:
    """Unifica propuestas y tareas, indexadas por proposal_id."""
    task_by_prop = {t.get("proposal_id"): t for t in tasks if t.get("proposal_id")}
    items: dict[str, dict] = {}
    for p in proposals:
        t = task_by_prop.get(p["id"])
        if t:
            items[p["id"]] = {
                "id": t["id"], "kind": "task", "proposal_id": p["id"], "title": t["title"],
                "due_date": t.get("due_date"), "status": t.get("status", "TODO"),
                "deps": p.get("depends_on", []), "evidence": p.get("evidence", ""),
                "source": p.get("source_filename", ""),
            }
        else:
            items[p["id"]] = {
                "id": p["id"], "kind": "proposal", "proposal_id": p["id"], "title": p["title"],
                "due_date": p.get("due_date"), "status": p.get("status", "PENDING_APPROVAL"),
                "deps": p.get("depends_on", []), "evidence": p.get("evidence", ""),
                "source": p.get("source_filename", ""),
            }
    # Tareas sin propuesta (no deberían existir, pero se revisan igual)
    for t in tasks:
        if not t.get("proposal_id") or t["proposal_id"] not in items:
            items[t["id"]] = {
                "id": t["id"], "kind": "task", "proposal_id": None, "title": t["title"],
                "due_date": t.get("due_date"), "status": t.get("status", "TODO"),
                "deps": [], "evidence": "", "source": "",
            }
    return items


def _date(value: Optional[str]) -> Optional[dt.date]:
    try:
        return dt.date.fromisoformat(value) if value else None
    except ValueError:
        return None


def _risk(kind: str, severity: str, title: str, reason: str, affected: list[dict], evidence: str, recommendation: str) -> dict:
    rid = hashlib.sha1((kind + "|" + "|".join(sorted(a["id"] for a in affected)) + "|" + reason).encode()).hexdigest()[:10]
    return {
        "id": f"risk-{rid}", "type": kind, "severity": severity, "title": title, "reason": reason,
        "affected": [{"id": a["id"], "kind": a["kind"], "title": a["title"]} for a in affected],
        "evidence": evidence.strip(), "recommendation": recommendation,
    }


def review(proposals: list[dict], tasks: list[dict], documents: list[dict] | None = None,
           today: Optional[dt.date] = None) -> list[dict]:
    today = today or dates.today()
    items = _items(proposals, tasks)
    open_items = {k: v for k, v in items.items() if v["status"] not in CLOSED}
    risks: list[dict] = []

    dependents: dict[str, list[dict]] = {}
    for it in open_items.values():
        for d in it["deps"]:
            dependents.setdefault(d, []).append(it)

    for key, it in open_items.items():
        due = _date(it["due_date"])
        label = "La tarea" if it["kind"] == "task" else "La propuesta"

        if due and due < today:
            days = (today - due).days
            risks.append(_risk(
                "OVERDUE", "HIGH", f"Vencida: {it['title']}",
                f"{label} tenía fecha límite {due.isoformat()} y sigue en estado {it['status']} ({days} día(s) de retraso).",
                [it], it["evidence"], "Confirmar con el cliente una nueva fecha o priorizarla hoy.",
            ))
        elif due and (due - today).days <= 2:
            risks.append(_risk(
                "DUE_SOON", "MEDIUM", f"Vence pronto: {it['title']}",
                f"Fecha límite {due.isoformat()} (en {(due - today).days} día(s)); estado actual {it['status']}.",
                [it], it["evidence"], "Verificar que tenga responsable y que no tenga dependencias pendientes.",
            ))

        if it["status"] == "BLOCKED":
            risks.append(_risk(
                "BLOCKED", "MEDIUM", f"Bloqueada: {it['title']}",
                "La tarea está marcada como BLOCKED en el tablero.",
                [it], it["evidence"], "Identificar el impedimento y asignar a alguien para resolverlo.",
            ))

        for dep_id in it["deps"]:
            dep = items.get(dep_id)
            if not dep:
                continue
            dep_due = _date(dep["due_date"])
            if dep["status"] == "REJECTED":
                risks.append(_risk(
                    "DEPENDENCY_REJECTED", "HIGH", f"Requisito rechazado para: {it['title']}",
                    f"«{it['title']}» requiere «{dep['title']}», pero esa propuesta fue rechazada.",
                    [it, dep], dep["evidence"], "Revisar si el requisito sigue siendo necesario o reabrirlo como tarea.",
                ))
            elif dep["status"] == "BLOCKED":
                risks.append(_risk(
                    "DEPENDENCY_BLOCKED", "HIGH", f"Dependencia bloqueada: {it['title']}",
                    f"«{it['title']}» no puede avanzar porque «{dep['title']}» está bloqueada.",
                    [it, dep], dep["evidence"], "Desbloquear primero la tarea requisito.",
                ))
            elif dep["status"] != "DONE":
                if due and dep_due and dep_due > due:
                    risks.append(_risk(
                        "DATE_CONFLICT", "HIGH", f"Conflicto de fechas: {it['title']}",
                        f"El requisito «{dep['title']}» vence el {dep_due.isoformat()}, después de «{it['title']}» ({due.isoformat()}).",
                        [it, dep], dep["evidence"], "Adelantar la fecha del requisito o renegociar la entrega.",
                    ))
                elif due and not dep_due:
                    risks.append(_risk(
                        "DEPENDENCY_NO_DATE", "MEDIUM", f"Requisito sin fecha: {dep['title']}",
                        f"«{it['title']}» vence el {due.isoformat()} y depende de «{dep['title']}», que no tiene fecha definida.",
                        [dep, it], dep["evidence"], f"Definir una fecha para «{dep['title']}» anterior al {due.isoformat()}.",
                    ))
                if it["status"] in {"IN_PROGRESS", "DONE"} and dep["status"] in {"TODO", "PENDING_APPROVAL"}:
                    risks.append(_risk(
                        "ORDER_VIOLATION", "MEDIUM", f"Orden de ejecución: {it['title']}",
                        f"«{it['title']}» avanzó a {it['status']} mientras su requisito «{dep['title']}» sigue en {dep['status']}.",
                        [it, dep], dep["evidence"], "Confirmar que el requisito se cumplió antes de continuar.",
                    ))

        if not due and key not in dependents and it["kind"] == "task":
            risks.append(_risk(
                "MISSING_DATE", "LOW", f"Sin fecha: {it['title']}",
                "La tarea aprobada no tiene fecha límite; el documento de origen no la especifica.",
                [it], it["evidence"], "Acordar una fecha con el solicitante.",
            ))

    for doc in documents or []:
        for info in (doc.get("missing_information") or [])[:5]:
            if "fecha" in info.lower():
                continue  # ya cubierto por los riesgos de fechas
            risks.append(_risk(
                "MISSING_INFO", "LOW", f"Información faltante en {doc.get('filename', 'documento')}",
                info, [{"id": doc["id"], "kind": "document", "title": doc.get("filename", "")}], "",
                "Pedir el dato al cliente antes de comprometer la entrega.",
            ))

    unique = {r["id"]: r for r in risks}
    return sorted(unique.values(), key=lambda r: (SEVERITY_RANK[r["severity"]], r["title"]))
