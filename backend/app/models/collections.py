"""MongoDB collection constants and document serialization helpers."""

from datetime import datetime, timezone
from typing import Any, Dict

USERS_COLLECTION = "users"
CONVERSATIONS_COLLECTION = "conversations"
DOCUMENTS_COLLECTION = "documents"
PREFERENCES_COLLECTION = "preferences"
TASKS_COLLECTION = "tasks"
EMERGENCY_CONTACTS_COLLECTION = "emergency_contacts"
EMERGENCY_PREFS_COLLECTION = "emergency_preferences"
EMERGENCY_SESSIONS_COLLECTION = "emergency_sessions"
EMERGENCY_RELAY_EVENTS_COLLECTION = "emergency_relay_events"
MEMORIES_COLLECTION = "memories"


def utc_now_iso() -> str:
    """Return the current UTC timestamp in ISO-8601 format."""
    return datetime.now(timezone.utc).isoformat()


def serialize_doc(doc: Dict[str, Any]) -> Dict[str, Any]:
    """Convert MongoDB ObjectId fields into string IDs for JSON responses."""
    out = dict(doc)
    if "_id" in out:
        out["id"] = str(out.pop("_id"))
    return out

