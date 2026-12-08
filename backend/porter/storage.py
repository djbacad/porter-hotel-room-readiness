"""Versioned objects for the board and immutable, content-addressed photo bytes."""

import sqlite3
from contextlib import closing
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Protocol
from uuid import uuid4

from .settings import ROOT, ConfigurationError, required, setting, storage_provider


@dataclass(frozen=True)
class Stored:
    data: bytes
    version: str


class Conflict(Exception):
    """Another writer won the conditional write, or the read version changed."""


class Store(Protocol):
    def get(self, key: str) -> Stored | None: ...
    def put(self, key: str, data: bytes, previous: str | None) -> None: ...


class LocalStore:
    def __init__(self, directory: Path):
        directory.mkdir(parents=True, exist_ok=True)
        self.path = directory / "porter.sqlite3"
        with closing(sqlite3.connect(self.path, timeout=10)) as db:
            db.execute("PRAGMA journal_mode=WAL")
            db.execute("CREATE TABLE IF NOT EXISTS objects "
                       "(key TEXT PRIMARY KEY, version TEXT NOT NULL, data BLOB NOT NULL)")

    def get(self, key: str) -> Stored | None:
        with closing(sqlite3.connect(self.path, timeout=10)) as db:
            row = db.execute("SELECT data, version FROM objects WHERE key = ?", (key,)).fetchone()
        return Stored(*row) if row else None

    def put(self, key: str, data: bytes, previous: str | None) -> None:
        version = uuid4().hex
        with closing(sqlite3.connect(self.path, timeout=10)) as db, db:
            if previous is None:
                cursor = db.execute("INSERT INTO objects VALUES (?, ?, ?) ON CONFLICT(key) DO NOTHING",
                                    (key, version, data))
            else:
                cursor = db.execute("UPDATE objects SET data=?, version=? WHERE key=? AND version=?",
                                    (data, version, key, previous))
            if cursor.rowcount != 1:
                raise Conflict


class S3Store:
    def __init__(self):
        import boto3
        from botocore.exceptions import ClientError
        self.error = ClientError
        self.bucket = required("PORTER_S3_BUCKET")
        self.client = boto3.client("s3", region_name=setting("AWS_REGION") or None)

    def get(self, key: str) -> Stored | None:
        try:
            result = self.client.get_object(Bucket=self.bucket, Key=key)
        except self.error as exc:
            if exc.response["Error"]["Code"] in {"NoSuchKey", "NotFound", "404"}:
                return None
            raise
        with closing(result["Body"]) as body:
            return Stored(body.read(), result["ETag"])

    def put(self, key: str, data: bytes, previous: str | None) -> None:
        condition = {"IfNoneMatch": "*"} if previous is None else {"IfMatch": previous}
        try:
            self.client.put_object(Bucket=self.bucket, Key=key, Body=data, **condition)
        except self.error as exc:
            code = exc.response["Error"]["Code"]
            if code in {"PreconditionFailed", "ConditionalRequestConflict", "409", "412"} or (
                previous is not None and code in {"NoSuchKey", "404"}
            ):
                raise Conflict from exc
            raise


class AzureStore:
    def __init__(self):
        from azure.core import MatchConditions
        from azure.core import exceptions
        from azure.storage.blob import BlobServiceClient
        container = required("PORTER_AZURE_CONTAINER")
        connection = setting("AZURE_STORAGE_CONNECTION_STRING")
        if connection:
            service = BlobServiceClient.from_connection_string(connection)
        else:
            from azure.identity import DefaultAzureCredential
            service = BlobServiceClient(required("PORTER_AZURE_ACCOUNT_URL"), DefaultAzureCredential())
        self.container = service.get_container_client(container)
        self.errors = exceptions
        self.match = MatchConditions.IfNotModified

    def get(self, key: str) -> Stored | None:
        try:
            reader = self.container.get_blob_client(key).download_blob()
            return Stored(reader.readall(), reader.properties.etag)
        except self.errors.ResourceNotFoundError as exc:
            if exc.error_code == "ContainerNotFound":
                raise
            return None
        except self.errors.ResourceModifiedError as exc:
            raise Conflict from exc

    def put(self, key: str, data: bytes, previous: str | None) -> None:
        options = {"overwrite": False} if previous is None else {
            "overwrite": True, "etag": previous, "match_condition": self.match,
        }
        try:
            self.container.get_blob_client(key).upload_blob(data, **options)
        except (self.errors.ResourceExistsError, self.errors.ResourceModifiedError) as exc:
            raise Conflict from exc
        except self.errors.ResourceNotFoundError as exc:
            if previous is not None and exc.error_code != "ContainerNotFound":
                raise Conflict from exc
            raise


class GoogleStore:
    def __init__(self):
        from google.api_core import exceptions
        from google.cloud import storage
        bucket = required("PORTER_GCS_BUCKET")
        self.bucket = storage.Client().bucket(bucket)
        self.errors = exceptions

    def get(self, key: str) -> Stored | None:
        metadata = self.bucket.get_blob(key)
        if metadata is None:
            return None
        generation = int(metadata.generation)
        try:
            data = self.bucket.blob(key).download_as_bytes(if_generation_match=generation)
        except (self.errors.PreconditionFailed, self.errors.NotFound) as exc:
            raise Conflict from exc
        return Stored(data, str(generation))

    def put(self, key: str, data: bytes, previous: str | None) -> None:
        try:
            self.bucket.blob(key).upload_from_string(data, if_generation_match=int(previous or 0))
        except self.errors.PreconditionFailed as exc:
            raise Conflict from exc


@lru_cache(maxsize=1)
def get_store() -> Store:
    provider = storage_provider()
    if provider == "local":
        directory = Path(setting("PORTER_DATA_DIR", ".porter"))
        return LocalStore(ROOT / directory)
    factory, extra = {"azure": (AzureStore, "azure"), "gcs": (GoogleStore, "google"),
                      "s3": (S3Store, "aws")}[provider]
    try:
        return factory()
    except ImportError as exc:
        raise ConfigurationError(f"Install the backend[{extra}] extra and restart Porter.") from exc
