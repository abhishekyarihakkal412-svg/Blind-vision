"""MongoDB client lifecycle and collection accessors with local in-memory fallback."""

import logging
from pathlib import Path
from typing import Optional

from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase

from .config import get_settings
from .in_memory_db import InMemoryDatabase

logger = logging.getLogger(__name__)

_client: Optional[AsyncIOMotorClient] = None
_database: Optional[AsyncIOMotorDatabase] = None
_is_override: bool = False
_mongo_connected: bool = False


async def connect_to_mongo() -> None:
    """Initialize Motor MongoDB client, or fall back to in-memory storage if unreachable."""
    global _client, _database, _mongo_connected
    if _is_override and _database is not None:
        return

    settings = get_settings()
    client = AsyncIOMotorClient(
        settings.mongodb_uri,
        serverSelectionTimeoutMS=2000,
        connectTimeoutMS=2000,
        socketTimeoutMS=4000,
    )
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
    except Exception as exc:
        client.close()
        _client = None
        fallback_path = (
            Path(__file__).resolve().parents[2] / "data" / "local_dev_db.json"
        )
        _database = InMemoryDatabase(persist_path=fallback_path)  # type: ignore[assignment]
        _mongo_connected = False
        logger.warning(
            "MongoDB not reachable at %s (%s). Using persistent local fallback store at %s.",
            settings.mongodb_uri,
            exc,
            fallback_path,
        )


async def close_mongo_connection() -> None:
    """Close the Motor MongoDB client cleanly on shutdown."""
    global _client, _database, _mongo_connected
    if _is_override:
        return
    if _client is not None:
        _client.close()
    _client = None
    _database = None
    _mongo_connected = False


def is_mongo_connected() -> bool:
    """Return True when connected to a live MongoDB server."""
    return _mongo_connected


def get_database() -> AsyncIOMotorDatabase:
    """Return the active database instance."""
    if _database is None:
        raise RuntimeError("Database has not been initialized.")
    return _database


def set_database_override(db: Optional[AsyncIOMotorDatabase]) -> None:
    """Override the database reference (used by automated tests)."""
    global _database, _is_override, _mongo_connected
    _database = db
    _is_override = db is not None
    _mongo_connected = False
