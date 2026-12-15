"""MongoDB client lifecycle and collection accessors with local in-memory fallback."""

import logging
from pathlib import Path
from typing import Any, Dict, Optional
from urllib.parse import urlparse

import certifi
from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase

from .config import get_settings
from .in_memory_db import InMemoryDatabase

logger = logging.getLogger(__name__)

_client: Optional[AsyncIOMotorClient] = None
_database: Optional[AsyncIOMotorDatabase] = None
_is_override: bool = False
_mongo_connected: bool = False
_last_db_error: Optional[str] = None


def _sanitize_mongo_target(uri: str) -> str:
    """Return only scheme and hostname without credentials or query parameters."""
    try:
        parsed = urlparse(uri)
        scheme = parsed.scheme or "mongodb"
        host = parsed.hostname or "unknown-host"
        return f"{scheme}://{host}"
    except Exception:
        return "mongodb://unknown-host"


async def connect_to_mongo() -> None:
    """Initialize Motor MongoDB client. Uses local fallback only in non-production."""
    global _client, _database, _mongo_connected, _last_db_error
    if _is_override and _database is not None:
        return

    settings = get_settings()
    uri = settings.mongodb_uri.strip()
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
        await db["users"].create_index("email", unique=True)
        await db["preferences"].create_index("user_id", unique=True)
        await db["conversations"].create_index([("user_id", 1), ("updated_at", -1)])
        await db["documents"].create_index([("user_id", 1), ("created_at", -1)])
        await db["tasks"].create_index([("user_id", 1), ("created_at", -1)])
        await db["emergency_contacts"].create_index([("user_id", 1), ("created_at", -1)])
        await db["emergency_preferences"].create_index("user_id", unique=True)
        await db["emergency_sessions"].create_index([("user_id", 1), ("started_at", -1)])
        await db["memories"].create_index([("user_id", 1), ("updated_at", -1)])
        _client = client
        _database = db
        _mongo_connected = True
        _last_db_error = None
    except Exception as exc:
        client.close()
        _client = None
        _mongo_connected = False
        safe_err = f"MongoDB connection failed for {safe_target} ({type(exc).__name__}: {exc})."
        _last_db_error = safe_err
        if is_production:
            _database = None
            logger.error(
                "%s Refusing local file fallback in production. Check MongoDB Atlas Network Access IP allowlist (e.g. Render outbound IPs or 0.0.0.0/0), mongodb+srv:// hostname, and database credentials.",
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
    global _client, _database, _mongo_connected, _last_db_error
    if _is_override:
        return
    if _client is not None:
        _client.close()
    _client = None
    _database = None
    _mongo_connected = False
    _last_db_error = None


def is_mongo_connected() -> bool:
    """Return True when connected to a live MongoDB server."""
    return _mongo_connected


def get_last_db_error() -> Optional[str]:
    """Return the last sanitized database connection error, if any."""
    return _last_db_error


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
