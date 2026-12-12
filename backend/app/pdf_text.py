"""Extracción local de texto (pypdf) para PDFs digitales y archivos .txt."""
from __future__ import annotations

import io
import re


class NeedsOCR(Exception):
    """El PDF no contiene texto digital (probablemente escaneado)."""


class UnreadableDocument(Exception):
    pass


def extract_text(data: bytes, content_type: str) -> str:
    if content_type == "text/plain":
        for enc in ("utf-8", "utf-8-sig", "latin-1"):
            try:
                return normalize(data.decode(enc))
            except UnicodeDecodeError:
                continue
        raise UnreadableDocument("No se pudo leer el archivo de texto.")

    if not data.startswith(b"%PDF"):
        raise UnreadableDocument("El archivo no es un PDF válido.")
    try:
        from pypdf import PdfReader

        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted:
            raise UnreadableDocument("El PDF está protegido con contraseña.")
        pages = [(page.extract_text() or "") for page in reader.pages[:30]]
    except UnreadableDocument:
        raise
    except Exception as exc:  # noqa: BLE001
        raise UnreadableDocument(f"No se pudo leer el PDF: {exc}") from exc

    text = normalize("\n".join(pages))
    if len(text) < 20:
        raise NeedsOCR("El PDF no contiene texto digital; requiere OCR (Amazon Textract, fuera del MVP).")
    return text


def normalize(text: str) -> str:
    text = text.replace("\r\n", "\n").replace("\r", "\n").replace(" ", " ")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def squash(text: str) -> str:
    """Forma comparable de un texto: minúsculas, sin comillas ni espacios repetidos."""
    text = text.lower().replace("“", '"').replace("”", '"').replace("’", "'")
    text = re.sub(r"[\"'«»]", "", text)
    return re.sub(r"\s+", " ", text).strip(" .;:,")
