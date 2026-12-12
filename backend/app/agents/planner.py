"""PLANNER — organización del trabajo (módulo determinista).

Recibe las tareas de SCOUT y agrega: rol sugerido normalizado, dependencias sin
ciclos, orden de ejecución y una explicación breve de cada sugerencia.
No cambia títulos ni fechas originales y no asigna personas.
"""
from __future__ import annotations

import re

from ..schemas import ROLES, ScoutTask
from .scout import ROLE_KEYWORDS, guess_role

PRIORITY_RANK = {"HIGH": 0, "MEDIUM": 1, "LOW": 2}


def _role_reason(task: ScoutTask, role: str, from_model: bool) -> str:
    if from_model:
        return f"Rol «{role}» sugerido por SCOUT a partir del contenido de la tarea."
    low = (task.title + " " + task.evidence).lower()
    for name, pattern in ROLE_KEYWORDS:
        if name == role:
            m = re.search(pattern, low)
            if m:
                return f"Rol «{role}» porque la tarea menciona «{m.group(0)}»."
    return f"Rol «{role}» por defecto: no hay pistas claras en el texto."


def _break_cycles(tasks: list[ScoutTask]) -> list[str]:
    """Elimina aristas que forman ciclos (A→B→A). Devuelve avisos."""
    notes: list[str] = []
    by_ref = {t.ref: t for t in tasks}
    state: dict[str, int] = {}

    def visit(ref: str, stack: list[str]):
        state[ref] = 1
        task = by_ref[ref]
        for dep in list(task.depends_on):
            if state.get(dep) == 1:
                task.depends_on.remove(dep)
                notes.append(f"Se ignoró una dependencia circular entre {ref} y {dep}.")
            elif state.get(dep) is None and dep in by_ref:
                visit(dep, stack + [ref])
        state[ref] = 2

    for t in tasks:
        if state.get(t.ref) is None:
            visit(t.ref, [])
    return notes


def plan(tasks: list[ScoutTask]) -> tuple[list[dict], list[str]]:
    """Devuelve una lista de dicts (uno por tarea, mismo orden) con la organización sugerida."""
    notes = _break_cycles(tasks)
    by_ref = {t.ref: t for t in tasks}

    # Orden topológico (Kahn); desempate por fecha, prioridad y aparición.
    indeg = {t.ref: len(t.depends_on) for t in tasks}
    children: dict[str, list[str]] = {t.ref: [] for t in tasks}
    for t in tasks:
        for d in t.depends_on:
            children[d].append(t.ref)
    position = {t.ref: i for i, t in enumerate(tasks)}

    def key(ref: str):
        t = by_ref[ref]
        return (t.due_date or "9999-12-31", PRIORITY_RANK[t.priority], position[ref])

    ready = sorted([r for r, n in indeg.items() if n == 0], key=key)
    order: list[str] = []
    while ready:
        ref = ready.pop(0)
        order.append(ref)
        for child in children[ref]:
            indeg[child] -= 1
            if indeg[child] == 0:
                ready.append(child)
        ready.sort(key=key)

    out: list[dict] = []
    for t in tasks:
        from_model = bool(t.suggested_role and t.suggested_role in ROLES)
        role = t.suggested_role if from_model else guess_role(t.title + " " + t.evidence)
        deps = [by_ref[d] for d in t.depends_on]
        dependency_reason = (
            "Requiere antes: " + "; ".join(f"«{d.title}»" for d in deps) + ". Dependencia indicada en el documento."
            if deps else None
        )
        blocks = [by_ref[c].title for c in children[t.ref]]
        out.append({
            "ref": t.ref,
            "suggested_role": role,
            "role_reason": _role_reason(t, role, from_model),
            "execution_order": order.index(t.ref) + 1,
            "depends_on_refs": list(t.depends_on),
            "dependency_reason": dependency_reason,
            "blocks_titles": blocks,
        })
    return out, notes
