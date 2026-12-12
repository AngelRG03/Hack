"""Modelos Pydantic: contrato JSON de la API y de los agentes."""
from __future__ import annotations

import datetime as dt
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator

Priority = Literal["HIGH", "MEDIUM", "LOW"]
ProposalStatus = Literal["PENDING_APPROVAL", "APPROVED", "REJECTED"]
TaskStatus = Literal["TODO", "IN_PROGRESS", "BLOCKED", "DONE"]
ProjectStatus = Literal["ACTIVE", "PAUSED", "COMPLETED"]

ROLES = ["Gerencia", "Comercial", "Técnico", "Finanzas", "Operaciones", "Legal"]


def _iso_or_none(value: Optional[str]) -> Optional[str]:
    if value in (None, "", "null"):
        return None
    try:
        return dt.date.fromisoformat(str(value)[:10]).isoformat()
    except ValueError:
        return None  # Nunca guardamos fechas con formato inválido.


# ---------- Salida de SCOUT (lo que debe devolver Bedrock) ----------

class ScoutTask(BaseModel):
    ref: str = Field(description="Identificador corto, p. ej. T1")
    title: str = Field(min_length=3, max_length=160)
    description: str = ""
    due_date: Optional[str] = Field(default=None, description="YYYY-MM-DD o null")
    due_date_text: Optional[str] = Field(default=None, description="Expresión de fecha tal como aparece en el texto")
    priority: Priority = "MEDIUM"
    suggested_role: Optional[str] = None
    evidence: str = Field(min_length=3, description="Fragmento exacto del documento")
    depends_on: list[str] = Field(default_factory=list)
    confidence: float = Field(default=0.5, ge=0, le=1)
    # Calculado por el backend (no por el modelo): la evidencia aparece literal en el documento.
    evidence_verified: Optional[bool] = None

    @field_validator("due_date", mode="before")
    @classmethod
    def _date(cls, v):
        return _iso_or_none(v)

    @field_validator("priority", mode="before")
    @classmethod
    def _prio(cls, v):
        v = str(v or "MEDIUM").upper()
        return {"ALTA": "HIGH", "MEDIA": "MEDIUM", "BAJA": "LOW"}.get(v, v if v in {"HIGH", "MEDIUM", "LOW"} else "MEDIUM")

    @field_validator("confidence", mode="before")
    @classmethod
    def _conf(cls, v):
        try:
            v = float(v)
        except (TypeError, ValueError):
            return 0.5
        return max(0.0, min(1.0, v))


class ScoutResult(BaseModel):
    summary: str = ""
    reference_date: Optional[str] = None
    tasks: list[ScoutTask] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)

    @field_validator("reference_date", mode="before")
    @classmethod
    def _ref(cls, v):
        return _iso_or_none(v)


# ---------- Entradas de la API ----------

class ProjectIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str = Field(default="", max_length=1000)


class TextDocumentIn(BaseModel):
    project_id: str
    title: str = Field(default="Texto pegado", max_length=160)
    text: str = Field(min_length=20)


class PresignIn(BaseModel):
    project_id: str
    filename: str = Field(min_length=1, max_length=200)
    content_type: str
    size: int = Field(gt=0)


class ProposalPatch(BaseModel):
    title: Optional[str] = Field(default=None, min_length=3, max_length=160)
    description: Optional[str] = None
    due_date: Optional[str] = None
    priority: Optional[Priority] = None
    suggested_role: Optional[str] = None

    @field_validator("due_date", mode="before")
    @classmethod
    def _date(cls, v):
        if v in (None, ""):
            return v
        iso = _iso_or_none(v)
        if iso is None:
            raise ValueError("due_date debe tener formato YYYY-MM-DD")
        return iso


class RejectIn(BaseModel):
    reason: str = Field(default="", max_length=500)


class TaskPatch(BaseModel):
    status: Optional[TaskStatus] = None
    assignee: Optional[str] = Field(default=None, max_length=120)
