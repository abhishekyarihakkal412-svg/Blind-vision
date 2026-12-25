"""MongoDB client lifecycle and collection accessors with local in-memory fallback."""

import asyncio
import importlib.metadata
import logging
import socket
import ssl
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

import certifi
import dns.resolver
from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase

from .config import get_settings
from .in_memory_db import InMemoryDatabase

logger = logging.getLogger(__name__)

_client: Optional[AsyncIOMotorClient] = None
_database: Optional[AsyncIOMotorDatabase] = None
_is_override: bool = False
_mongo_connected: bool = False
_last_db_error: Optional[str] = None
_last_db_diagnostics: Optional[Dict[str, Any]] = None


def _sanitize_mongo_target(uri: str) -> str:
    """Return only scheme and hostname without credentials or query parameters."""
    try:
        parsed = urlparse(uri)
        scheme = parsed.scheme or "mongodb"
        host = parsed.hostname or "unknown-host"
        return f"{scheme}://{host}"
    except Exception:
        return "mongodb://unknown-host"


def _run_atlas_diagnostics(uri: str) -> Dict[str, Any]:
    """Run safe DNS SRV/TXT, TCP 27017, and TLS handshake diagnostics without secrets."""
    ca_path = certifi.where()
    diag: Dict[str, Any] = {
        "python": sys.version.split()[0],
        "openssl": ssl.OPENSSL_VERSION,
        "pymongo": importlib.metadata.version("pymongo"),
        "certifi_ca_exists": Path(ca_path).exists(),
        "target": _sanitize_mongo_target(uri),
    }
    try:
        parsed = urlparse(uri)
        host = parsed.hostname or ""
        if not host:
            diag["dns_error"] = "Missing hostname in MONGODB_URI."
            return diag

        shard_host = host
        shard_port = parsed.port or 27017

        if parsed.scheme == "mongodb+srv":
            try:
                srv_answers = dns.resolver.resolve(f"_mongodb._tcp.{host}", "SRV", lifetime=4.0)
                shards: List[str] = [
                    f"{str(r.target).rstrip('.')}:{r.port}" for r in srv_answers
                ]
                diag["srv_targets"] = shards
                if srv_answers:
                    first = list(srv_answers)[0]
                    shard_host = str(first.target).rstrip(".")
                    shard_port = int(first.port)
            except Exception as exc:
                diag["srv_error"] = f"{type(exc).__name__}: {exc}"
                return diag

            try:
                txt_answers = dns.resolver.resolve(host, "TXT", lifetime=4.0)
                diag["txt_records_count"] = len(txt_answers)
            except Exception as exc:
                diag["txt_error"] = f"{type(exc).__name__}: {exc}"

        try:
            with socket.create_connection((shard_host, shard_port), timeout=5.0) as raw_sock:
                diag["tcp_connect"] = f"ok ({shard_host}:{shard_port})"
                ctx = ssl.create_default_context(cafile=ca_path)
                try:
                    with ctx.wrap_socket(raw_sock, server_hostname=shard_host) as tls_sock:
                        diag["tls_handshake"] = f"ok ({tls_sock.version()})"
                except Exception as tls_exc:
                    diag["tls_handshake"] = f"failed ({type(tls_exc).__name__}: {tls_exc})"
        except Exception as tcp_exc:
            diag["tcp_connect"] = f"failed ({type(tcp_exc).__name__}: {tcp_exc})"
    except Exception as exc:
        diag["diagnostic_error"] = f"{type(exc).__name__}: {exc}"

    return diag


async def ensure_database_indexes(db: AsyncIOMotorDatabase) -> None:
    """Create required unique and query indexes on MongoDB collections."""
    await db["users"].create_index("email", unique=True)
    await db["preferences"].create_index("user_id", unique=True)
    await db["conversations"].create_index([("user_id", 1), ("updated_at", -1)])
    await db["documents"].create_index([("user_id", 1), ("created_at", -1)])
    await db["tasks"].create_index([("user_id", 1), ("created_at", -1)])
    await db["emergency_contacts"].create_index([("user_id", 1), ("created_at", -1)])
    await db["emergency_preferences"].create_index("user_id", unique=True)
    await db["emergency_sessions"].create_index([("user_id", 1), ("started_at", -1)])
    await db["emergency_sessions"].create_index(
        [("user_id", 1), ("event_id", 1)],
        unique=True,
        partialFilterExpression={"event_id": {"$type": "string"}},
    )
    await db["emergency_relay_events"].create_index(
        "event_id",
        unique=True,
        partialFilterExpression={"event_id": {"$type": "string"}},
    )
    await db["emergency_relay_events"].create_index(
        "contact_results.message_sid", sparse=True
    )
    await db["memories"].create_index([("user_id", 1), ("updated_at", -1)])


async def connect_to_mongo() -> None:
    """Initialize Motor MongoDB client. Uses local fallback only in non-production."""
    global _client, _database, _mongo_connected, _last_db_error, _last_db_diagnostics
    if _is_override and _database is not None:
        return

    settings = get_settings()
    uri = settings.mongodb_uri.strip().strip('"').strip("'")
    is_production = settings.app_env.strip().lower() == "production"
    is_atlas_or_srv = uri.startswith("mongodb+srv://") or ".mongodb.net" in uri
    safe_target = _sanitize_mongo_target(uri)

    client_kwargs: Dict[str, Any] = {
        "serverSelectionTimeoutMS": 10000 if (is_production or is_atlas_or_srv) else 2500,
        "connectTimeoutMS": 10000 if (is_production or is_atlas_or_srv) else 2500,
        "socketTimeoutMS": 20000 if (is_production or is_atlas_or_srv) else 5000,
    }
    if is_atlas_or_srv:
        # Enforce strict TLS verification using certifi CA bundle
        client_kwargs["tls"] = True
        client_kwargs["tlsCAFile"] = certifi.where()

    client = AsyncIOMotorClient(uri, **client_kwargs)
    db = client[settings.mongodb_db_name]

    try:
        await client.admin.command("ping")
        await ensure_database_indexes(db)
        _client = client
        _database = db
        _mongo_connected = True
        _last_db_error = None
        _last_db_diagnostics = None
    except Exception as exc:
        client.close()
        _client = None
        _mongo_connected = False
        safe_err = f"MongoDB connection failed for {safe_target} ({type(exc).__name__}: {exc})."
        _last_db_error = safe_err
        if is_atlas_or_srv or is_production:
            _last_db_diagnostics = await asyncio.to_thread(_run_atlas_diagnostics, uri)
            logger.error("MongoDB Atlas diagnostics: %s", _last_db_diagnostics)
        else:
            _last_db_diagnostics = None
        if is_production:
            _database = None
            logger.error(
                "%s Refusing local file fallback in production.",
                safe_err,
            )
            return

        fallback_path = (
            Path(__file__).resolve().parents[2] / "data" / "local_dev_db.json"
        )
        _database = InMemoryDatabase(persist_path=fallback_path)  # type: ignore[assignment]
        logger.warning(
            "%s Using persistent local fallback store at %s.",
            safe_err,
            fallback_path,
        )


async def close_mongo_connection() -> None:
    """Close the Motor MongoDB client cleanly on shutdown."""
    global _client, _database, _mongo_connected, _last_db_error, _last_db_diagnostics
    if _is_override:
        return
    if _client is not None:
        _client.close()
    _client = None
    _database = None
    _mongo_connected = False
    _last_db_error = None
    _last_db_diagnostics = None


def is_mongo_connected() -> bool:
    """Return True when connected to a live MongoDB server."""
    return _mongo_connected


def get_last_db_error() -> Optional[str]:
    """Return the last sanitized database connection error, if any."""
    return _last_db_error


def get_last_db_diagnostics() -> Optional[Dict[str, Any]]:
    """Return safe runtime DNS/TCP/TLS diagnostics when database connection fails."""
    return _last_db_diagnostics


def get_database() -> AsyncIOMotorDatabase:
    """Return the active database instance."""
    if _database is None:
        raise RuntimeError(
            _last_db_error
            or "Database connection is unavailable in production."
        )
    return _database


def set_database_override(db: Optional[AsyncIOMotorDatabase]) -> None:
    """Override the database reference (used by automated tests)."""
    global _database, _is_override, _mongo_connected
    _database = db
    _is_override = db is not None
    _mongo_connected = False
