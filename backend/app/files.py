"""Almacenamiento de documentos originales: S3 privado en AWS, disco en local."""
from __future__ import annotations

import os
from pathlib import Path

from .config import settings

ALLOWED_TYPES = {
    "application/pdf": ".pdf",
    "text/plain": ".txt",
}


class S3Storage:
    def __init__(self, bucket: str, region: str):
        import boto3
        from botocore.config import Config

        self.bucket = bucket
        # Firma v4 y endpoint regional para que la URL prefirmada funcione desde el navegador.
        self.s3 = boto3.client(
            "s3",
            region_name=region,
            endpoint_url=f"https://s3.{region}.amazonaws.com",
            config=Config(signature_version="s3v4"),
        )

    def presign_upload(self, key: str, content_type: str, max_bytes: int, doc_id: str) -> dict:
        """URL prefirmada POST: S3 rechaza archivos de otro tipo o mayores al límite."""
        post = self.s3.generate_presigned_post(
            Bucket=self.bucket,
            Key=key,
            Fields={"Content-Type": content_type},
            Conditions=[
                {"Content-Type": content_type},
                ["content-length-range", 1, max_bytes],
            ],
            ExpiresIn=300,
        )
        return {"url": post["url"], "fields": post["fields"], "method": "POST"}

    def put_bytes(self, key: str, data: bytes, content_type: str) -> None:
        self.s3.put_object(Bucket=self.bucket, Key=key, Body=data, ContentType=content_type)

    def get_bytes(self, key: str) -> bytes:
        return self.s3.get_object(Bucket=self.bucket, Key=key)["Body"].read()

    def size(self, key: str) -> int | None:
        try:
            return int(self.s3.head_object(Bucket=self.bucket, Key=key)["ContentLength"])
        except Exception:  # noqa: BLE001 - el objeto aún no existe
            return None

    def download_url(self, key: str, filename: str) -> str:
        return self.s3.generate_presigned_url(
            "get_object",
            Params={"Bucket": self.bucket, "Key": key, "ResponseContentDisposition": f'inline; filename="{filename}"'},
            ExpiresIn=300,
        )


class LocalStorage:
    """Para desarrollo sin AWS: guarda los archivos en disco."""

    def __init__(self, root: str):
        self.root = Path(root)
        self.root.mkdir(parents=True, exist_ok=True)

    def _path(self, key: str) -> Path:
        path = (self.root / key).resolve()
        if not str(path).startswith(str(self.root.resolve())):
            raise ValueError("clave inválida")
        return path

    def presign_upload(self, key: str, content_type: str, max_bytes: int, doc_id: str) -> dict:
        # La API local recibe la carga en /local-upload/{doc_id} (ruta relativa a la API).
        return {"url": f"/local-upload/{doc_id}", "fields": {}, "method": "POST"}

    def put_bytes(self, key: str, data: bytes, content_type: str) -> None:
        path = self._path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)

    def get_bytes(self, key: str) -> bytes:
        return self._path(key).read_bytes()

    def size(self, key: str) -> int | None:
        path = self._path(key)
        return path.stat().st_size if path.exists() else None

    def download_url(self, key: str, filename: str) -> str:
        return ""


_storage = None


def get_storage():
    global _storage
    if _storage is None:
        if settings.storage_mode == "dynamodb" and settings.bucket_name:
            _storage = S3Storage(settings.bucket_name, settings.aws_region)
        else:
            _storage = LocalStorage(settings.local_upload_dir)
    return _storage


def safe_filename(name: str) -> str:
    base = os.path.basename(name).strip() or "documento"
    keep = "".join(c if c.isalnum() or c in "._- " else "_" for c in base)
    return keep[:120]
