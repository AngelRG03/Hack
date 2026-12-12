"""Utilidades de fechas en español. Nunca se inventa una fecha: si no hay
expresión explícita (o una fecha de referencia inequívoca para un día de la
semana), el resultado es None."""
from __future__ import annotations

import datetime as dt
import os
import re
from typing import Optional
from zoneinfo import ZoneInfo

MONTHS = {
    "enero": 1, "febrero": 2, "marzo": 3, "abril": 4, "mayo": 5, "junio": 6, "julio": 7,
    "agosto": 8, "septiembre": 9, "setiembre": 9, "octubre": 10, "noviembre": 11, "diciembre": 12,
}
WEEKDAYS = {"lunes": 0, "martes": 1, "miércoles": 2, "miercoles": 2, "jueves": 3, "viernes": 4, "sábado": 5, "sabado": 5, "domingo": 6}

_MONTH_RE = "|".join(MONTHS)
LONG_DATE = re.compile(rf"\b(\d{{1,2}})\s+de\s+({_MONTH_RE})(?:\s+(?:de|del)\s+(\d{{4}}))?", re.I)
NUM_DATE = re.compile(r"\b(\d{1,2})/(\d{1,2})/(\d{4})\b")
ISO_DATE = re.compile(r"\b(\d{4})-(\d{2})-(\d{2})\b")
WEEKDAY_RE = re.compile(r"\b(?:el\s+)?(?:próximo\s+|proximo\s+)?(lunes|martes|miércoles|miercoles|jueves|viernes|sábado|sabado|domingo)\b", re.I)
REFERENCE_RE = re.compile(r"fecha(?:\s+de\s+(?:emisión|emision|envío|envio|solicitud))?\s*:\s*([^\n]+)", re.I)


def today() -> dt.date:
    return dt.datetime.now(ZoneInfo(os.getenv("TZ_NAME", "America/Mexico_City"))).date()


def _safe(y: int, m: int, d: int) -> Optional[dt.date]:
    try:
        return dt.date(y, m, d)
    except ValueError:
        return None


def find_explicit_date(text: str, default_year: Optional[int] = None) -> tuple[Optional[dt.date], Optional[str]]:
    """Primera fecha explícita del texto → (fecha, expresión original)."""
    for regex in (ISO_DATE, NUM_DATE, LONG_DATE):
        m = regex.search(text)
        if not m:
            continue
        if regex is ISO_DATE:
            return _safe(int(m[1]), int(m[2]), int(m[3])), m[0]
        if regex is NUM_DATE:
            return _safe(int(m[3]), int(m[2]), int(m[1])), m[0]
        year = int(m[3]) if m[3] else default_year
        if year is None:
            return None, m[0]  # día y mes sin año: ambiguo, no se interpreta
        return _safe(year, MONTHS[m[2].lower()], int(m[1])), m[0]
    return None, None


def find_reference_date(text: str) -> Optional[dt.date]:
    m = REFERENCE_RE.search(text)
    if not m:
        return None
    date, _ = find_explicit_date(m[1])
    return date


def resolve_date(sentence: str, reference: Optional[dt.date]) -> tuple[Optional[dt.date], Optional[str]]:
    """Fecha de una oración. Un día de la semana solo se interpreta con fecha de referencia."""
    date, expr = find_explicit_date(sentence, reference.year if reference else None)
    if expr:
        return date, expr
    m = WEEKDAY_RE.search(sentence)
    if m:
        if reference is None:
            return None, m[0]
        target = WEEKDAYS[m[1].lower()]
        delta = (target - reference.weekday()) % 7 or 7
        return reference + dt.timedelta(days=delta), m[0]
    return None, None
