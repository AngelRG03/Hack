"""Persistencia en tabla única (PK/SK) — DynamoDB en AWS, memoria en local.

Diseño (ver docs/arquitectura.md):
    PK = ORG#<tenant>    SK = PROFILE | USER#.. | PROJECT#.. | DOC#.. | PROPOSAL#.. | TASK#.. | EVENT#..
Todas las consultas van acotadas por la PK del tenant, así los datos de cada
organización quedan separados y el backend valida el acceso por tenant_id.
"""
from __future__ import annotations

import copy
import datetime as dt
import threading
import uuid
from decimal import Decimal
from typing import Any, Optional

from .config import settings


def now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()


def new_id(kind: str) -> str:
    return f"{kind}-{uuid.uuid4().hex[:10]}"


def _to_dynamo(value: Any) -> Any:
    if isinstance(value, float):
        return Decimal(str(value))
    if isinstance(value, dict):
        return {k: _to_dynamo(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_to_dynamo(v) for v in value]
    return value


def _from_dynamo(value: Any) -> Any:
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    if isinstance(value, dict):
        return {k: _from_dynamo(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_from_dynamo(v) for v in value]
    return value


class ConflictError(Exception):
    pass


class Repo:
    """Interfaz mínima que usa la API."""

    def __init__(self, tenant_id: str):
        self.tenant_id = tenant_id
        self.pk = f"ORG#{tenant_id}"

    def put(self, sk: str, data: dict) -> dict:  # pragma: no cover - interfaz
        raise NotImplementedError

    def get(self, sk: str) -> Optional[dict]:  # pragma: no cover
        raise NotImplementedError

    def list(self, prefix: str) -> list[dict]:  # pragma: no cover
        raise NotImplementedError

    def update(self, sk: str, fields: dict, expected: Optional[dict] = None) -> dict:  # pragma: no cover
        """Actualiza campos. `expected` = condiciones {campo: valor}; si no se cumplen → ConflictError."""
        raise NotImplementedError

    # Utilidad compartida
    def _item(self, sk: str, data: dict) -> dict:
        item = {k: v for k, v in data.items()}
        item.update({"PK": self.pk, "SK": sk, "tenant_id": self.tenant_id})
        return item


class MemoryRepo(Repo):
    def __init__(self, tenant_id: str):
        super().__init__(tenant_id)
        self._items: dict[str, dict] = {}
        self._lock = threading.Lock()

    def put(self, sk, data):
        item = self._item(sk, data)
        with self._lock:
            self._items[sk] = copy.deepcopy(item)
        return copy.deepcopy(item)

    def get(self, sk):
        item = self._items.get(sk)
        return copy.deepcopy(item) if item else None

    def list(self, prefix):
        with self._lock:
            return [copy.deepcopy(v) for k, v in sorted(self._items.items()) if k.startswith(prefix)]

    def update(self, sk, fields, expected=None):
        with self._lock:
            if sk not in self._items:
                raise KeyError(sk)
            for k, v in (expected or {}).items():
                if self._items[sk].get(k) != v:
                    raise ConflictError(f"{k} != {v}")
            self._items[sk].update(copy.deepcopy(fields))
            return copy.deepcopy(self._items[sk])


class DynamoRepo(Repo):
    def __init__(self, tenant_id: str, table_name: str, region: str):
        super().__init__(tenant_id)
        import boto3
        from boto3.dynamodb.conditions import Key

        self._key = Key
        self.table = boto3.resource("dynamodb", region_name=region).Table(table_name)

    def put(self, sk, data):
        item = self._item(sk, data)
        self.table.put_item(Item=_to_dynamo(item))
        return item

    def get(self, sk):
        res = self.table.get_item(Key={"PK": self.pk, "SK": sk})
        item = res.get("Item")
        return _from_dynamo(item) if item else None

    def list(self, prefix):
        items: list[dict] = []
        kwargs = {"KeyConditionExpression": self._key("PK").eq(self.pk) & self._key("SK").begins_with(prefix)}
        while True:
            res = self.table.query(**kwargs)
            items.extend(_from_dynamo(i) for i in res.get("Items", []))
            if "LastEvaluatedKey" not in res:
                return items
            kwargs["ExclusiveStartKey"] = res["LastEvaluatedKey"]

    def update(self, sk, fields, expected=None):
        from botocore.exceptions import ClientError

        if not fields:
            return self.get(sk)
        names, values, sets, conds = {}, {}, [], ["attribute_exists(PK)"]
        for i, (k, v) in enumerate(fields.items()):
            names[f"#f{i}"] = k
            values[f":v{i}"] = _to_dynamo(v)
            sets.append(f"#f{i} = :v{i}")
        for j, (k, v) in enumerate((expected or {}).items()):
            names[f"#c{j}"] = k
            values[f":c{j}"] = _to_dynamo(v)
            conds.append(f"#c{j} = :c{j}")
        try:
            res = self.table.update_item(
                Key={"PK": self.pk, "SK": sk},
                UpdateExpression="SET " + ", ".join(sets),
                ExpressionAttributeNames=names,
                ExpressionAttributeValues=values,
                ConditionExpression=" AND ".join(conds),
                ReturnValues="ALL_NEW",
            )
        except ClientError as exc:
            if exc.response.get("Error", {}).get("Code") == "ConditionalCheckFailedException":
                if self.get(sk) is None:
                    raise KeyError(sk) from exc
                raise ConflictError(sk) from exc
            raise
        return _from_dynamo(res["Attributes"])


_repos: dict[str, Repo] = {}


def get_repo(tenant_id: Optional[str] = None) -> Repo:
    tenant = tenant_id or settings.tenant_id
    if tenant not in _repos:
        if settings.storage_mode == "dynamodb":
            _repos[tenant] = DynamoRepo(tenant, settings.table_name, settings.aws_region)
        else:
            _repos[tenant] = MemoryRepo(tenant)
    return _repos[tenant]


def reset_repos() -> None:
    """Solo para pruebas."""
    _repos.clear()
