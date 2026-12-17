"""Gemini API integration for chat, vision understanding, summarization, and work drafts."""

import base64
import json
import re
import time
from typing import Any, List, Optional, Tuple

from app.core.config import get_settings
from app.schemas.assistant import ChatTurnInput
from app.schemas.work import EmailDraftRequest, ResumeRequest
from app.utils.language import language_instruction

FALLBACK_MODELS = [
    "gemini-3.1-flash-lite",
    "gemini-3.5-flash-lite",
]


def is_gemini_configured() -> bool:
    """Return True if a non-placeholder GEMINI_API_KEY is configured."""
    key = get_settings().gemini_api_key.strip()
    return bool(key) and key != "your-gemini-api-key"


def _get_client():
    from google import genai
    from google.genai import types

    settings = get_settings()
    return genai.Client(
        api_key=settings.gemini_api_key,
        http_options=types.HttpOptions(timeout=25000),
    )


def _is_transient_capacity_error(exc: Exception) -> bool:
    msg = str(exc).upper()
    return any(
        token in msg
        for token in (
            "503",
            "504",
            "DEADLINE_EXCEEDED",
            "UNAVAILABLE",
            "429",
            "RESOURCE_EXHAUSTED",
            "HIGH DEMAND",
            "OVERLOADED",
            "404",
            "NOT_FOUND",
            "TIMEOUT",
        )
    )


def _candidate_models() -> List[str]:
    primary = get_settings().gemini_model.strip()
    ordered = [primary] if primary else []
    for model_name in FALLBACK_MODELS:
        if model_name not in ordered:
            ordered.append(model_name)
    return ordered


def _generate_with_fallback(contents: Any, config: Any):
    """Call Gemini with automatic retry and fallback across Flash models on 503/429."""
    client = _get_client()
    candidates = _candidate_models()
    last_exc: Optional[Exception] = None

    for idx, model_name in enumerate(candidates):
        try:
            return client.models.generate_content(
                model=model_name,
                contents=contents,
                config=config,
            )
        except Exception as exc:
            last_exc = exc
            if _is_transient_capacity_error(exc) and idx < len(candidates) - 1:
                time.sleep(0.6)
                continue
            raise

    if last_exc is not None:
        if _is_transient_capacity_error(last_exc):
            raise RuntimeError(
                f"All configured Gemini vision models failed due to transient capacity/timeout errors ({type(last_exc).__name__}: {last_exc}). Please try again in a moment."
            ) from last_exc
        raise last_exc
    raise RuntimeError("No Gemini models configured.")


def generate_chat_reply(
    message: str,
    language: str,
    history: List[ChatTurnInput],
) -> Tuple[str, bool]:
    """Generate a context-aware conversational response via Gemini or local fallback."""
    if not is_gemini_configured():
        return (
            f'Received: "{message}". Configure GEMINI_API_KEY in backend/.env to enable live Gemini conversational responses.',
            False,
        )

    from google.genai import types

    history_lines = "\n".join(
        f"{turn.role.upper()}: {turn.text}" for turn in history[-8:]
    )
    prompt = (
        f"{language_instruction(language)}\n"
        "You are VisionMate, an accessibility assistant for visually impaired and low-vision users. "
        "Never claim to perform physical obstacle detection or replace a white cane. "
        "Never claim to have sent an email or submitted a form.\n\n"
        f"Conversation so far:\n{history_lines}\n\n"
        f"USER: {message}\nASSISTANT:"
    )

    response = _generate_with_fallback(
        contents=prompt,
        config=types.GenerateContentConfig(temperature=0.4),
    )
    text = (response.text or "").strip()
    return (text or "I could not generate a response right now.", True)


def analyze_image_with_gemini(
    image_bytes: bytes,
    mime_type: str,
    focus_mode: str,
    language: str,
) -> Tuple[str, Optional[str], str, str, bool]:
    """
    Analyze an image with Gemini Vision.
    Returns (description, detected_text, confidence, uncertainty_note, used_ai).
    """
    default_uncertainty = (
        "AI descriptions may miss small details or misread blurry text. "
        "Always verify critical information such as medication labels, expiry dates, or currency. "
        "VisionMate does not provide obstacle detection."
    )

    if not is_gemini_configured():
        encoded_kb = max(1, len(image_bytes) // 1024)
        return (
            f"Image received by FastAPI ({encoded_kb} KB, {mime_type}) with focus '{focus_mode}'. "
            "Set GEMINI_API_KEY in backend/.env to enable live Gemini image descriptions.",
            None,
            "low",
            default_uncertainty,
            False,
        )

    from google.genai import types

    focus_prompt = {
        "read-text": "Prioritize reading any visible text, signs, or labels accurately.",
        "identify-object": "Identify the primary object clearly, including color, shape, and notable details.",
        "general": "Describe the overall scene, key objects, spatial layout, and any visible text.",
    }.get(focus_mode, "Describe the image clearly for a visually impaired user.")

    instruction = (
        f"{language_instruction(language)}\n"
        f"{focus_prompt}\n"
        "Return strict JSON with keys: description (string), detected_text (string or null), "
        "confidence ('high' | 'moderate' | 'low'), uncertainty_note (string). "
        "Never claim obstacle detection or navigation safety."
    )

    image_part = types.Part.from_bytes(data=image_bytes, mime_type=mime_type)
    response = _generate_with_fallback(
        contents=[instruction, image_part],
        config=types.GenerateContentConfig(
            temperature=0.2,
            max_output_tokens=220,
            response_mime_type="application/json",
        ),
    )

    raw = (response.text or "").strip()
    try:
        parsed = json.loads(raw)
        confidence = parsed.get("confidence", "moderate")
        if confidence not in ("high", "moderate", "low"):
            confidence = "moderate"
        return (
            str(parsed.get("description") or raw),
            parsed.get("detected_text"),
            confidence,
            str(parsed.get("uncertainty_note") or default_uncertainty),
            True,
        )
    except json.JSONDecodeError:
        return (raw or "No description returned.", None, "moderate", default_uncertainty, True)


def extract_document_with_gemini(
    file_bytes: bytes,
    mime_type: str,
    language: str,
) -> Optional[str]:
    """
    Use Gemini multimodal extraction for scanned PDFs or images when Tesseract
    is unavailable or yields empty text. Preserves page markers and tables clearly.
    """
    if not is_gemini_configured():
        return None

    from google.genai import types

    prompt = (
        f"{language_instruction(language)}\n"
        "Extract all readable text accurately from this document for a blind user listening via text-to-speech.\n"
        "For multi-page PDFs, start each page with [Page N]. Preserve headings clearly and format any tables row-by-row with '|' separators.\n"
        "Do not invent missing text."
    )
    doc_part = types.Part.from_bytes(data=file_bytes, mime_type=mime_type)
    try:
        res = _generate_with_fallback(
            contents=[prompt, doc_part],
            config=types.GenerateContentConfig(temperature=0.1),
        )
        text = (res.text or "").strip()
        return text or None
    except Exception:
        return None


def _local_document_fallback(
    sentences: List[str],
    question: Optional[str] = None,
) -> Tuple[str, List[str], Optional[str], bool]:
    summary = " ".join(sentences[:3]) if sentences else "No text extracted."
    key_points = sentences[:4]
    answer = None
    if question:
        q_words = [
            w
            for w in re.findall(r"[^\W_]+", question.lower(), flags=re.UNICODE)
            if len(w) > 2
        ]
        matches = [
            s for s in sentences if any(w in s.lower() for w in q_words)
        ]
        answer = (
            " ".join(matches[:2])
            if matches
            else "No matching lines found in the extracted text (local keyword search)."
        )
    return (summary, key_points, answer, False)


def summarize_and_answer_document(
    extracted_text: str,
    language: str,
    question: Optional[str] = None,
) -> Tuple[str, List[str], Optional[str], bool]:
    """Summarize document text or answer a question grounded in the document."""
    sentences = [
        s.strip()
        for s in extracted_text.replace("\r\n", "\n").split("\n")
        if s.strip()
    ]

    if not is_gemini_configured():
        return _local_document_fallback(sentences, question)

    from google.genai import types

    excerpt = extracted_text[:18000]

    if question:
        prompt = (
            f"{language_instruction(language)}\n"
            "Answer the user's question strictly using the document text below. "
            "If the document does not contain the answer, say so clearly.\n\n"
            f"DOCUMENT:\n{excerpt}\n\nQUESTION: {question}"
        )
        try:
            res = _generate_with_fallback(
                contents=prompt,
                config=types.GenerateContentConfig(temperature=0.2),
            )
            return ("", [], (res.text or "").strip(), True)
        except Exception:
            return _local_document_fallback(sentences, question)

    prompt = (
        f"{language_instruction(language)}\n"
        "Summarize the following extracted document text into JSON with keys: "
        "summary (string, 2-4 sentences) and key_points (array of up to 5 short strings).\n\n"
        f"DOCUMENT:\n{excerpt}"
    )
    try:
        res = _generate_with_fallback(
            contents=prompt,
            config=types.GenerateContentConfig(
                temperature=0.2,
                response_mime_type="application/json",
            ),
        )
        raw = (res.text or "").strip()
        try:
            parsed = json.loads(raw)
            return (
                str(parsed.get("summary") or raw),
                [str(p) for p in parsed.get("key_points", [])][:5],
                None,
                True,
            )
        except json.JSONDecodeError:
            return (raw, sentences[:3], None, True)
    except Exception:
        return _local_document_fallback(sentences, None)


def generate_resume_text(payload: ResumeRequest) -> Tuple[str, bool]:
    """Generate a clean ATS-friendly resume strictly from user-supplied fields."""
    if is_gemini_configured():
        from google.genai import types

        prompt = (
            f"{language_instruction(payload.language)}\n"
            "Format a clean, ATS-friendly plain-text resume using ONLY the facts provided below. "
            "Do not invent employers, degrees, dates, or skills.\n\n"
            f"Name: {payload.full_name}\n"
            f"Target Role: {payload.target_role}\n"
            f"Email: {payload.email}\n"
            f"Phone: {payload.phone}\n"
            f"Summary: {payload.summary}\n"
            f"Skills: {payload.skills}\n"
            f"Experience: {payload.experience}\n"
            f"Education: {payload.education}\n"
        )
        res = _generate_with_fallback(
            contents=prompt,
            config=types.GenerateContentConfig(temperature=0.3),
        )
        text = (res.text or "").strip()
        if text:
            return (text, True)

    parts = [
        payload.full_name.strip().upper(),
        payload.target_role.strip(),
        " | ".join(p for p in [payload.email.strip(), payload.phone.strip()] if p),
        "",
        "PROFESSIONAL SUMMARY",
        payload.summary.strip()
        or f"Dedicated {payload.target_role.strip()} committed to quality execution.",
    ]
    skills = [s.strip() for s in payload.skills.split(",") if s.strip()]
    if skills:
        parts.extend(["", "CORE SKILLS", "\n".join(f"- {s}" for s in skills)])
    if payload.experience.strip():
        parts.extend(["", "EXPERIENCE", payload.experience.strip()])
    if payload.education.strip():
        parts.extend(["", "EDUCATION", payload.education.strip()])

    return ("\n".join(line for line in parts if line is not None), False)


def generate_email_text(payload: EmailDraftRequest) -> Tuple[str, str, bool]:
    """Draft a professional email (never sent automatically)."""
    subject_line = payload.subject.strip() or "Follow-up Regarding Our Discussion"

    if is_gemini_configured():
        from google.genai import types

        prompt = (
            f"{language_instruction(payload.language)}\n"
            "Draft a clear, accessible professional email in JSON with keys: subject (string), body (string). "
            f"Tone: {payload.tone}. Recipient: {payload.recipient or 'Recipient'}. "
            f"Sender name: {payload.sender_name or 'VisionMate User'}. "
            f"Subject hint: {subject_line}. Purpose: {payload.purpose}"
        )
        res = _generate_with_fallback(
            contents=prompt,
            config=types.GenerateContentConfig(
                temperature=0.3,
                response_mime_type="application/json",
            ),
        )
        raw = (res.text or "").strip()
        try:
            parsed = json.loads(raw)
            return (
                str(parsed.get("subject") or subject_line),
                str(parsed.get("body") or raw),
                True,
            )
        except json.JSONDecodeError:
            pass

    recipient_name = (
        payload.recipient.split("@")[0]
        if "@" in payload.recipient
        else payload.recipient.strip() or "Team"
    )
    greeting = (
        f"Hi {recipient_name},"
        if payload.tone == "friendly"
        else f"Dear {recipient_name},"
    )
    opening = (
        ""
        if payload.tone == "concise"
        else "I hope you are doing well.\n\n"
        if payload.tone == "friendly"
        else "I hope this message finds you well.\n\n"
    )
    closing = (
        "Best regards,"
        if payload.tone == "concise"
        else "Warm regards,"
        if payload.tone == "friendly"
        else "Sincerely,"
    )
    sender = (payload.sender_name or "VisionMate User").strip()
    body = (
        f"{greeting}\n\n"
        f"{opening}"
        f"{payload.purpose.strip()}\n\n"
        "Please let me know if you need any additional details.\n\n"
        f"{closing}\n{sender}"
    )
    return (subject_line, body, False)


def decode_base64_image(raw_base64: str) -> bytes:
    """Decode raw or data-URI prefixed base64 image payloads."""
    cleaned = raw_base64.strip()
    if "," in cleaned and cleaned.startswith("data:"):
        cleaned = cleaned.split(",", 1)[1]
    return base64.b64decode(cleaned)


def classify_command_with_gemini(
    command: str,
    language: str,
    allowed_intents: List[str],
    current_screen: Optional[str] = None,
) -> Optional[dict]:
    """
    Use Gemini to map natural-language speech into a strictly allowlisted intent.
    Returns parsed JSON dict with intent/params/confidence or None if unavailable.
    """
    if not is_gemini_configured():
        return None

    from google.genai import types

    intent_list = ", ".join(allowed_intents)
    screen_note = current_screen or "unknown"
    prompt = (
        f"{language_instruction(language)}\n"
        "You are the intent classifier for VisionMate, a voice-controlled accessibility app.\n"
        "Map the user's spoken command to ONLY one intent from the allowed list below.\n"
        "Do NOT invent new intents, code, or routes. If no specific app action matches, return intent 'general_query'.\n"
        f"Current screen: {screen_note}\n"
        f"Allowed intents: {intent_list}\n\n"
        "Return strict JSON with keys:\n"
        '- "intent": string (must be in allowed intents)\n'
        '- "params": object (optional string/boolean/number parameters such as title, question, language, theme_mode, delta)\n'
        '- "confidence": number between 0 and 1\n'
        '- "response_text": short natural confirmation or clarification in the active language\n\n'
        f'User command: "{command}"'
    )

    try:
        res = _generate_with_fallback(
            contents=prompt,
            config=types.GenerateContentConfig(
                temperature=0.1,
                response_mime_type="application/json",
            ),
        )
        raw = (res.text or "").strip()
        if not raw:
            return None
        parsed = json.loads(raw)
        if not isinstance(parsed, dict):
            return None
        intent = str(parsed.get("intent") or "").strip()
        if intent not in allowed_intents:
            return None
        params = parsed.get("params") if isinstance(parsed.get("params"), dict) else {}
        return {
            "intent": intent,
            "params": params,
            "confidence": float(parsed.get("confidence", 0.85) or 0.85),
            "response_text": str(parsed.get("response_text") or "").strip(),
        }
    except Exception:
        return None
