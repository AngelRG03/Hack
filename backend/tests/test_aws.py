"""Pruebas de la capa AWS (DynamoDB y S3) con moto, sin tocar una cuenta real."""
import os
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
moto = pytest.importorskip("moto")

os.environ.setdefault("AWS_ACCESS_KEY_ID", "testing")
os.environ.setdefault("AWS_SECRET_ACCESS_KEY", "testing")


@pytest.fixture()
def aws():
    with moto.mock_aws():
        import boto3
        boto3.client("dynamodb", region_name="us-east-1").create_table(
            TableName="teamflow-test",
            KeySchema=[{"AttributeName": "PK", "KeyType": "HASH"}, {"AttributeName": "SK", "KeyType": "RANGE"}],
            AttributeDefinitions=[{"AttributeName": "PK", "AttributeType": "S"}, {"AttributeName": "SK", "AttributeType": "S"}],
            BillingMode="PAY_PER_REQUEST",
        )
        boto3.client("s3", region_name="us-east-1").create_bucket(Bucket="teamflow-docs-test")
        yield


def test_dynamo_repo_roundtrip(aws):
    from app.store import ConflictError, DynamoRepo

    repo = DynamoRepo("demo", "teamflow-test", "us-east-1")
    repo.put("PROPOSAL#p1", {"id": "p1", "status": "PENDING_APPROVAL", "confidence": 0.75, "depends_on": []})
    repo.put("PROPOSAL#p2", {"id": "p2", "status": "PENDING_APPROVAL", "confidence": 1.0})
    repo.put("TASK#t1", {"id": "t1"})
    assert [p["id"] for p in repo.list("PROPOSAL#")] == ["p1", "p2"]
    assert repo.get("PROPOSAL#p1")["confidence"] == 0.75
    updated = repo.update("PROPOSAL#p1", {"status": "APPROVED"}, expected={"status": "PENDING_APPROVAL"})
    assert updated["status"] == "APPROVED" and updated["tenant_id"] == "demo"
    with pytest.raises(ConflictError):
        repo.update("PROPOSAL#p1", {"status": "REJECTED"}, expected={"status": "PENDING_APPROVAL"})
    with pytest.raises(KeyError):
        repo.update("PROPOSAL#nope", {"status": "APPROVED"})
    # Aislamiento por tenant
    other = DynamoRepo("otra-org", "teamflow-test", "us-east-1")
    assert other.list("PROPOSAL#") == []


def test_s3_presigned_post_has_limits(aws):
    from app.files import S3Storage

    storage = S3Storage("teamflow-docs-test", "us-east-1")
    up = storage.presign_upload("demo/proj/doc.pdf", "application/pdf", 5 * 1024 * 1024, "doc")
    assert up["method"] == "POST" and "policy" in {k.lower() for k in up["fields"]}
    storage.put_bytes("demo/proj/doc.txt", b"hola", "text/plain")
    assert storage.get_bytes("demo/proj/doc.txt") == b"hola"
    assert storage.size("demo/proj/doc.txt") == 4
    assert storage.size("demo/proj/missing.txt") is None
