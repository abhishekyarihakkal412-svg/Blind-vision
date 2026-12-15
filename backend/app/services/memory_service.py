"""Smart Memory extraction, hybrid retrieval, conflict-safe sync, and user-isolated CRUD."""

from datetime import datetime, timedelta, timezone
import json
import re
import uuid
from typing import Dict, List, Optional, Tuple

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.models.collections import MEMORIES_COLLECTION, utc_now_iso
from app.schemas.memory import (
    STANDARD_MEMORY_CATEGORIES,
    MemoryBulkDeleteRequest,
    MemoryCreateRequest,
    MemoryDateFilter,
    MemoryExtractResponse,
    MemoryOut,
    MemorySearchMatch,
    MemorySearchRequest,
    MemorySearchResponse,
    MemoryUpdateRequest,
)
from app.services.gemini_service import _generate_with_fallback, is_gemini_configured
from app.utils.language import language_instruction

STOP_WORDS = {
    "what", "was", "were", "the", "a", "an", "did", "do", "does", "i", "me", "my",
    "you", "your", "is", "are", "it", "that", "this", "those", "these", "to", "of",
    "in", "on", "for", "about", "with", "from", "save", "saved", "remember", "note",
    "notes", "memory", "memories", "find", "show", "give", "tell", "read", "get",
    "everything", "all", "information", "info", "which", "when", "where", "who",
    "told", "please", "yesterday", "today", "last", "week", "month", "important",
}

SYNONYM_GROUPS = [
    {"phone", "number", "contact", "mobile", "call", "telephone"},
    {"address", "location", "place", "residence", "home", "college"},
    {"assignment", "deadline", "due", "homework", "project", "submission", "exam"},
    {"meeting", "schedule", "appointment", "calendar"},
    {"document", "passport", "aadhaar", "pan", "id", "certificate"},
]


def _localize(language: str, en: str, kn: str, hi: str) -> str:
    if language == "kn":
        return kn
    if language == "hi":
        return hi
    return en


def _tokenize(text: str) -> List[str]:
    raw_tokens = re.findall(r"[^\W_]+", text.lower(), flags=re.UNICODE)
    return [t for t in raw_tokens if len(t) > 1 and t not in STOP_WORDS]


def _expand_tokens(tokens: List[str]) -> List[str]:
    expanded = list(tokens)
    seen = set(tokens)
    for tok in tokens:
        for group in SYNONYM_GROUPS:
            if tok in group:
                for alt in group:
                    if alt not in seen:
                        expanded.append(alt)
                        seen.add(alt)
    return expanded


def _parse_iso(dt_str: str) -> Optional[datetime]:
    if not dt_str:
        return None
    try:
        dt = datetime.fromisoformat(dt_str.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except Exception:
        return None


def _matches_date_filter(doc: dict, date_filter: MemoryDateFilter) -> bool:
    if date_filter == "all":
        return True
    dt = _parse_iso(doc.get("created_at", "")) or _parse_iso(doc.get("updated_at", ""))
    if not dt:
        return False
    now = datetime.now(timezone.utc)
    today = now.date()
    doc_date = dt.date()

    if date_filter == "today":
        return doc_date == today
    if date_filter == "yesterday":
        return doc_date == (today - timedelta(days=1))
    if date_filter == "last_week":
        return (today - timedelta(days=14)) <= doc_date <= today
    if date_filter == "last_month":
        # Match either previous calendar month or 15..62 days ago
        first_of_this_month = today.replace(day=1)
        prev_month_end = first_of_this_month - timedelta(days=1)
        prev_month_start = prev_month_end.replace(day=1)
        return (prev_month_start <= doc_date <= prev_month_end) or (
            (today - timedelta(days=62)) <= doc_date <= (today - timedelta(days=14))
        )
    return True


def _infer_category_and_title(utterance: str) -> Tuple[str, str, bool]:
    cleaned = utterance.strip()
    lower = cleaned.lower()
    is_important = any(
        w in lower
        for w in (
            "important",
            "urgent",
            "critical",
            "ಪ್ರಮುಖ",
            "ಮುಖ್ಯ",
            "महत्वपूर्ण",
            "जरूरी",
        )
    )

    phone_match = re.search(r"(\+?\d[\d\s-]{6,15}\d)", cleaned)
    if phone_match or any(
        w in lower
        for w in ("phone", "number", "contact", "mobile", "ದೂರವಾಣಿ", "ಫೋನ್", "ನಂಬರ್", "फ़ोन", "नंबर")
    ):
        name_match = re.search(
            r"(?:belongs to|for|of)\s+([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?)",
            cleaned,
        ) or re.search(r"\b([A-Z][a-zA-Z]+)'s\s+(?:phone|number|contact)", cleaned)
        person = name_match.group(1).strip() if name_match else ""
        title = f"{person}'s phone number" if person else "Saved phone number"
        return ("Contacts and Phone Numbers", title, is_important)

    if any(
        w in lower
        for w in ("address", "located", "location", "street", "road", "ವಿಳಾಸ", "ಪತ್ತೆ", "पता", "लोकेशन")
    ):
        if "college" in lower:
            title = "College address"
        elif "home" in lower:
            title = "Home address"
        elif "office" in lower or "work" in lower:
            title = "Office address"
        else:
            title = "Saved address"
        return ("Addresses and Locations", title, is_important)

    if any(
        w in lower
        for w in ("assignment", "exam", "study", "college", "homework", "class", "syllabus", "ಪರೀಕ್ಷೆ", "ಅಧ್ಯಯನ", "असाइनमेंट", "परीक्षा", "कॉलेज")
    ):
        title = "Assignment deadline" if "assignment" in lower or "due" in lower else "Study note"
        return ("Education and Study Notes", title, is_important)

    if any(w in lower for w in ("meeting", "client", "office", "resume", "report", "salary", "project", "ಕೆಲಸ", "काम", "ऑफिस")):
        return ("Work and Professional Information", "Work note", is_important)

    if any(w in lower for w in ("remind", "reminder", "task", "todo", "due", "deadline", "appointment")):
        return ("Tasks and Reminders", "Reminder note", is_important)

    if any(w in lower for w in ("passport", "aadhaar", "pan card", "license", "document", "certificate", "ದಾಖಲೆ", "दस्तावेज़")):
        return ("Important Documents", "Document reference", True)

    if any(w in lower for w in ("birthday", "blood group", "allergy", "medicine", "doctor", "family", "personal")):
        return ("Personal Information", "Personal information", is_important)

    # Trim leading command verb for clean default title
    stripped = re.sub(
        r"^(?:please\s+)?(?:remember(?:\s+that)?|save(?:\s+this(?:\s+information)?(?:\s+as)?)?|note(?:\s+down)?|store)\s+",
        "",
        cleaned,
        flags=re.IGNORECASE,
    ).strip()
    short_title = stripped[:55].rstrip(".,!?") or "Saved memory"
    return ("General Notes", short_title, is_important)


def extract_memory_from_utterance(utterance: str, language: str = "en") -> MemoryExtractResponse:
    """Extract structured title, factual content, category, keywords, and importance."""
    cleaned = utterance.strip()
    content = re.sub(
        r"^(?:please\s+)?(?:remember(?:\s+that)?|save(?:\s+this(?:\s+information)?(?:\s+as\s+(?:an?\s+)?important\s+note)?(?:\s*:)?)|note(?:\s+down)?)\s*[:,-]?\s*",
        "",
        cleaned,
        flags=re.IGNORECASE,
    ).strip() or cleaned

    category, title, is_important = _infer_category_and_title(cleaned)
    keywords = _tokenize(f"{title} {content}")[:10]
    used_ai = False

    if is_gemini_configured():
        try:
            from google.genai import types

            prompt = (
                f"{language_instruction(language)}\n"
                "Extract structured personal memory metadata from the user's utterance into JSON with keys: "
                "title (short string), content (factual string preserving exact names, phone numbers, dates, and addresses), "
                f"category (one of {list(STANDARD_MEMORY_CATEGORIES)}), keywords (array of up to 8 lowercase keywords), "
                "is_important (boolean). Never invent or alter numbers, dates, or names.\n\n"
                f"UTTERANCE: {cleaned}"
            )
            res = _generate_with_fallback(
                contents=prompt,
                config=types.GenerateContentConfig(
                    temperature=0.1,
                    response_mime_type="application/json",
                ),
            )
            parsed = json.loads((res.text or "").strip())
            ai_title = str(parsed.get("title") or "").strip()
            ai_content = str(parsed.get("content") or "").strip()
            ai_cat = str(parsed.get("category") or "").strip()
            if ai_title:
                title = ai_title[:120]
            if ai_content:
                content = ai_content
            if ai_cat in STANDARD_MEMORY_CATEGORIES:
                category = ai_cat
            if isinstance(parsed.get("keywords"), list):
                keywords = [str(k).lower().strip() for k in parsed["keywords"] if str(k).strip()][:10]
            if isinstance(parsed.get("is_important"), bool):
                is_important = is_important or parsed["is_important"]
            used_ai = True
        except Exception:
            used_ai = False

    return MemoryExtractResponse(
        title=title,
        content=content,
        category=category,
        keywords=keywords,
        is_important=is_important,
        used_ai=used_ai,
    )


def _to_memory_out(doc: dict) -> MemoryOut:
    return MemoryOut(
        memory_id=doc["memory_id"],
        user_id=doc["user_id"],
        title=doc["title"],
        content=doc["content"],
        category=doc.get("category", "General Notes"),
        keywords=list(doc.get("keywords", [])),
        is_important=bool(doc.get("is_important", False)),
        language=doc.get("language", "en"),
        created_at=doc["created_at"],
        updated_at=doc["updated_at"],
    )


async def create_memory(
    db: AsyncIOMotorDatabase,
    user_id: str,
    payload: MemoryCreateRequest,
) -> MemoryOut:
    now = utc_now_iso()
    if payload.raw_utterance and not payload.title.strip():
        extracted = extract_memory_from_utterance(payload.raw_utterance, payload.language)
        title = extracted.title
        content = payload.content.strip() or extracted.content
        category = payload.category if payload.category != "General Notes" else extracted.category
        keywords = payload.keywords or extracted.keywords
        is_important = payload.is_important or extracted.is_important
    else:
        content = payload.content.strip()
        inferred_cat, inferred_title, inferred_imp = _infer_category_and_title(
            f"{payload.title} {content}"
        )
        title = payload.title.strip() or inferred_title
        category = payload.category.strip() or inferred_cat
        keywords = payload.keywords or _tokenize(f"{title} {content}")[:10]
        is_important = payload.is_important or inferred_imp

    memory_id = payload.memory_id or f"mem_{uuid.uuid4().hex[:12]}"
    created_at = payload.created_at or now
    updated_at = payload.updated_at or now

    doc = {
        "memory_id": memory_id,
        "user_id": user_id,
        "title": title,
        "content": content,
        "category": category,
        "keywords": [k.lower().strip() for k in keywords if k.strip()],
        "is_important": is_important,
        "language": payload.language,
        "created_at": created_at,
        "updated_at": updated_at,
    }
    await db[MEMORIES_COLLECTION].insert_one(doc)
    return _to_memory_out(doc)


async def list_memories(
    db: AsyncIOMotorDatabase,
    user_id: str,
    category: Optional[str] = None,
    important_only: bool = False,
    date_filter: MemoryDateFilter = "all",
    limit: int = 50,
) -> List[MemoryOut]:
    query: Dict[str, object] = {"user_id": user_id}
    if category:
        query["category"] = category
    if important_only:
        query["is_important"] = True

    docs = await db[MEMORIES_COLLECTION].find(query).to_list(length=300)
    filtered = [d for d in docs if _matches_date_filter(d, date_filter)]
    filtered.sort(key=lambda d: d.get("updated_at", ""), reverse=True)
    return [_to_memory_out(d) for d in filtered[:limit]]


async def get_memory_by_id(
    db: AsyncIOMotorDatabase,
    user_id: str,
    memory_id: str,
) -> Optional[MemoryOut]:
    doc = await db[MEMORIES_COLLECTION].find_one(
        {"memory_id": memory_id, "user_id": user_id}
    )
    return _to_memory_out(doc) if doc else None


async def update_memory(
    db: AsyncIOMotorDatabase,
    user_id: str,
    memory_id: str,
    payload: MemoryUpdateRequest,
) -> Optional[MemoryOut]:
    existing = await db[MEMORIES_COLLECTION].find_one(
        {"memory_id": memory_id, "user_id": user_id}
    )
    if not existing:
        return None

    now = payload.updated_at or utc_now_iso()
    title = payload.title.strip() if payload.title is not None else existing["title"]
    content = payload.content.strip() if payload.content is not None else existing["content"]
    category = payload.category.strip() if payload.category is not None else existing["category"]
    keywords = (
        [k.lower().strip() for k in payload.keywords if k.strip()]
        if payload.keywords is not None
        else _tokenize(f"{title} {content}")[:10]
    )
    is_important = (
        payload.is_important
        if payload.is_important is not None
        else bool(existing.get("is_important", False))
    )
    language = payload.language or existing.get("language", "en")

    updates = {
        "title": title,
        "content": content,
        "category": category,
        "keywords": keywords,
        "is_important": is_important,
        "language": language,
        "updated_at": now,
    }
    await db[MEMORIES_COLLECTION].update_one(
        {"memory_id": memory_id, "user_id": user_id},
        {"$set": updates},
    )
    merged = {**existing, **updates}
    return _to_memory_out(merged)


async def delete_memory(
    db: AsyncIOMotorDatabase,
    user_id: str,
    memory_id: str,
) -> bool:
    res = await db[MEMORIES_COLLECTION].delete_one(
        {"memory_id": memory_id, "user_id": user_id}
    )
    return res.deleted_count > 0


async def delete_memories_by_filter(
    db: AsyncIOMotorDatabase,
    user_id: str,
    payload: MemoryBulkDeleteRequest,
) -> int:
    if payload.memory_ids:
        res = await db[MEMORIES_COLLECTION].delete_many(
            {"user_id": user_id, "memory_id": {"$in": payload.memory_ids}}
        )
        return int(res.deleted_count)

    if payload.date_filter and payload.date_filter != "all":
        docs = await db[MEMORIES_COLLECTION].find({"user_id": user_id}).to_list(length=300)
        ids_to_delete = [
            d["memory_id"] for d in docs if _matches_date_filter(d, payload.date_filter)
        ]
        if not ids_to_delete:
            return 0
        res = await db[MEMORIES_COLLECTION].delete_many(
            {"user_id": user_id, "memory_id": {"$in": ids_to_delete}}
        )
        return int(res.deleted_count)

    return 0


def _infer_search_filters(query: str) -> Tuple[MemoryDateFilter, Optional[str], bool]:
    lower = query.lower()
    date_filter: MemoryDateFilter = "all"
    if any(w in lower for w in ("yesterday", "ನಿನ್ನೆ", "कल")):
        date_filter = "yesterday"
    elif any(w in lower for w in ("today", "ಇಂದು", "आज")):
        date_filter = "today"
    elif any(w in lower for w in ("last week", "this week", "ಕಳೆದ ವಾರ", "पिछले हफ्ते")):
        date_filter = "last_week"
    elif any(w in lower for w in ("last month", "ಕಳೆದ ತಿಂಗಳು", "पिछले महीने")):
        date_filter = "last_month"

    important_only = "important" in lower or "ಪ್ರಮುಖ" in lower or "महत्वपूर्ण" in lower
    category_hint: Optional[str] = None
    if any(w in lower for w in ("phone", "number", "contact", "mobile")):
        category_hint = "Contacts and Phone Numbers"
    elif any(w in lower for w in ("address", "addresses", "location", "located")):
        category_hint = "Addresses and Locations"
    elif any(w in lower for w in ("assignment", "deadline", "college", "exam", "study")):
        category_hint = "Education and Study Notes"

    return (date_filter, category_hint, important_only)


async def search_memories(
    db: AsyncIOMotorDatabase,
    user_id: str,
    payload: MemorySearchRequest,
) -> MemorySearchResponse:
    """Hybrid keyword + category + date + optional Gemini query understanding search."""
    query_text = payload.query.strip()
    inferred_date, inferred_cat, inferred_imp = _infer_search_filters(query_text)
    date_filter = payload.date_filter if payload.date_filter != "all" else inferred_date
    category_filter = payload.category or inferred_cat
    important_only = payload.important_only or inferred_imp

    used_ai = False
    ai_keywords: List[str] = []
    if query_text and is_gemini_configured():
        try:
            from google.genai import types

            ai_prompt = (
                "Analyze this personal memory recall question and return JSON with keys: "
                "keywords (array of key nouns/names/topics), "
                "date_filter ('all'|'today'|'yesterday'|'last_week'|'last_month'), "
                "important_only (boolean). Do not invent facts.\n\n"
                f"QUESTION: {query_text}"
            )
            res = _generate_with_fallback(
                contents=ai_prompt,
                config=types.GenerateContentConfig(
                    temperature=0.0,
                    response_mime_type="application/json",
                ),
            )
            parsed = json.loads((res.text or "").strip())
            if isinstance(parsed.get("keywords"), list):
                ai_keywords = [str(k).lower().strip() for k in parsed["keywords"] if str(k).strip()]
            used_ai = True
        except Exception:
            used_ai = False

    base_tokens = _tokenize(query_text)
    for k in ai_keywords:
        if k not in base_tokens and k not in STOP_WORDS:
            base_tokens.append(k)
    expanded_tokens = _expand_tokens(base_tokens)

    docs = await db[MEMORIES_COLLECTION].find({"user_id": user_id}).to_list(length=400)
    date_candidates = [d for d in docs if _matches_date_filter(d, date_filter)]

    scored: List[MemorySearchMatch] = []
    for doc in date_candidates:
        if important_only and not doc.get("is_important"):
            continue
        if payload.category and doc.get("category") != payload.category:
            continue

        title_l = doc.get("title", "").lower()
        content_l = doc.get("content", "").lower()
        cat_l = doc.get("category", "").lower()
        kw_list = [str(k).lower() for k in doc.get("keywords", [])]
        combined = f"{title_l} {content_l} {' '.join(kw_list)} {cat_l}"

        score = 0.0
        if base_tokens:
            for tok in base_tokens:
                if tok in title_l:
                    score += 30.0
                if tok in kw_list:
                    score += 22.0
                if tok in content_l:
                    score += 18.0
            for tok in expanded_tokens:
                if tok not in base_tokens and re.search(rf"\b{re.escape(tok)}\b", combined):
                    score += 8.0
            if category_filter and doc.get("category") == category_filter:
                score += 12.0
        else:
            # Pure filter query (e.g. "What important information did I save today?")
            score = 20.0
            if category_filter and doc.get("category") == category_filter:
                score += 15.0

        if score > 0:
            scored.append(MemorySearchMatch(memory=_to_memory_out(doc), score=score))

    scored.sort(
        key=lambda m: (m.score, m.memory.updated_at),
        reverse=True,
    )
    top_matches = scored[: payload.limit]

    if not top_matches:
        not_found = _localize(
            payload.language,
            "I couldn't find that information in your saved memories.",
            "ನಿಮ್ಮ ಉಳಿಸಿದ ನೆನಪುಗಳಲ್ಲಿ ಆ ಮಾಹಿತಿ ಕಂಡುಬಂದಿಲ್ಲ.",
            "मुझे आपकी सहेजी गई यादों में वह जानकारी नहीं मिली।",
        )
        return MemorySearchResponse(
            matches=[],
            answer_text=not_found,
            multiple_matches=False,
            used_ai=used_ai,
        )

    ask_all = any(
        w in query_text.lower()
        for w in ("everything", "show me all", "list all", "recent notes", "saved addresses")
    )
    if (
        not ask_all
        and len(top_matches) > 1
        and top_matches[1].score >= top_matches[0].score * 0.78
    ):
        options_text = " ".join(
            f"{idx + 1}. {m.memory.title}: {m.memory.content}"
            for idx, m in enumerate(top_matches[:3])
        )
        clarification = _localize(
            payload.language,
            f"I found {min(3, len(top_matches))} matching memories. {options_text} Which one would you like?",
            f"ನನಗೆ {min(3, len(top_matches))} ಹೊಂದಾಣಿಕೆಯ ನೆನಪುಗಳು ಕಂಡುಬಂದಿವೆ. {options_text} ನಿಮಗೆ ಯಾವುದು ಬೇಕು?",
            f"मुझे {min(3, len(top_matches))} मिलती-जुलती यादें मिली हैं। {options_text} आपको इनमें से कौन सी चाहिए?",
        )
        return MemorySearchResponse(
            matches=top_matches,
            answer_text=clarification,
            multiple_matches=True,
            clarification_prompt=clarification,
            used_ai=used_ai,
        )

    if ask_all and len(top_matches) > 1:
        joined = " ".join(
            f"{idx + 1}. {m.memory.title}: {m.memory.content}"
            for idx, m in enumerate(top_matches[:5])
        )
        return MemorySearchResponse(
            matches=top_matches,
            answer_text=f"Here is what you saved: {joined}",
            multiple_matches=False,
            used_ai=used_ai,
        )

    best = top_matches[0].memory
    prefix = ""
    if date_filter == "yesterday":
        prefix = "Yesterday, you saved "
    elif date_filter == "today":
        prefix = "Today, you saved "
    elif date_filter == "last_week":
        prefix = "Last week, you saved "

    answer = (
        f"{prefix}{best.title}. {best.content}"
        if prefix
        else f"{best.title}: {best.content}"
    )
    return MemorySearchResponse(
        matches=top_matches,
        answer_text=answer,
        multiple_matches=False,
        used_ai=used_ai,
    )


async def sync_memories(
    db: AsyncIOMotorDatabase,
    user_id: str,
    incoming: List[MemoryCreateRequest],
) -> Tuple[List[MemoryOut], int, int]:
    """Merge offline-created/updated notes without overwriting newer server timestamps."""
    synced_count = 0
    skipped_older_count = 0

    for item in incoming:
        if item.memory_id:
            existing = await db[MEMORIES_COLLECTION].find_one(
                {"memory_id": item.memory_id, "user_id": user_id}
            )
            if existing:
                server_dt = _parse_iso(existing.get("updated_at", ""))
                client_dt = _parse_iso(item.updated_at or "")
                if server_dt and client_dt and client_dt <= server_dt:
                    skipped_older_count += 1
                    continue
                await update_memory(
                    db,
                    user_id,
                    item.memory_id,
                    MemoryUpdateRequest(
                        title=item.title or existing["title"],
                        content=item.content,
                        category=item.category,
                        keywords=item.keywords,
                        is_important=item.is_important,
                        language=item.language,
                        updated_at=item.updated_at,
                    ),
                )
                synced_count += 1
                continue

        await create_memory(db, user_id, item)
        synced_count += 1

    all_memories = await list_memories(db, user_id, limit=200)
    return (all_memories, synced_count, skipped_older_count)
