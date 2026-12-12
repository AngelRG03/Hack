"""Configuración leída de variables de entorno.

En AWS (Lambda) los valores vienen de template.yaml. En local se pueden
definir en backend/.env o en la terminal. Nunca se guardan claves de AWS aquí:
Lambda usa su rol de ejecución y en local se usa el perfil de AWS CLI.
"""
from __future__ import annotations

import os
from dataclasses import dataclass, field


def _bool(name: str, default: bool) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "si", "sí"}


@dataclass(frozen=True)
class Settings:
    # "dynamodb" en AWS; "memory" para desarrollo local sin AWS.
    storage_mode: str = field(default_factory=lambda: os.getenv("STORAGE_MODE", "memory"))
    table_name: str = field(default_factory=lambda: os.getenv("TABLE_NAME", "teamflow"))
    bucket_name: str = field(default_factory=lambda: os.getenv("BUCKET_NAME", ""))
    aws_region: str = field(default_factory=lambda: os.getenv("AWS_REGION", os.getenv("AWS_DEFAULT_REGION", "us-east-2")))

    # "bedrock" usa Amazon Bedrock; "fallback" usa el extractor determinista de respaldo.
    llm_mode: str = field(default_factory=lambda: os.getenv("LLM_MODE", "fallback"))
    bedrock_model_id: str = field(default_factory=lambda: os.getenv("BEDROCK_MODEL_ID", "amazon.nova-lite-v1:0"))
    bedrock_max_tokens: int = field(default_factory=lambda: int(os.getenv("BEDROCK_MAX_TOKENS", "3000")))

    tenant_id: str = field(default_factory=lambda: os.getenv("TENANT_ID", "demo"))
    # Si se define, todas las rutas (salvo /health) exigen la cabecera X-Demo-Key.
    demo_access_code: str = field(default_factory=lambda: os.getenv("DEMO_ACCESS_CODE", ""))
    cors_origins: str = field(default_factory=lambda: os.getenv("CORS_ORIGINS", "*"))

    max_upload_bytes: int = field(default_factory=lambda: int(os.getenv("MAX_UPLOAD_BYTES", str(5 * 1024 * 1024))))
    max_text_chars: int = field(default_factory=lambda: int(os.getenv("MAX_TEXT_CHARS", "20000")))
    seed_demo: bool = field(default_factory=lambda: _bool("SEED_DEMO", True))
    local_upload_dir: str = field(default_factory=lambda: os.getenv("LOCAL_UPLOAD_DIR", "/tmp/teamflow-uploads"))


settings = Settings()
