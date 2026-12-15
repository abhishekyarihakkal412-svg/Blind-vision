"""Structured multilingual NLU command classification with strict route/intent allowlist."""

import re
from dataclasses import dataclass
from typing import Any, Dict, Iterable, Optional

from app.schemas.assistant import CommandResponse
from app.services.gemini_service import classify_command_with_gemini


@dataclass(frozen=True)
class IntentSpec:
    target_route: Optional[str]
    action_type: Optional[str]
    requires_confirmation: bool = False


ALLOWED_ROUTES = frozenset(
    {
        "/dashboard",
        "/voice-assistant",
        "/vision",
        "/document-reader",
        "/work-assistant",
        "/conversation-history",
        "/profile",
        "/accessibility-settings",
        "/navigation",
        "/emergency-sos",
        "/smart-memory",
    }
)

INTENT_REGISTRY: Dict[str, IntentSpec] = {
    "go_home": IntentSpec("/dashboard", "navigate"),
    "open_dashboard": IntentSpec("/dashboard", "navigate"),
    "go_back": IntentSpec(None, "go_back"),
    "open_voice_assistant": IntentSpec("/voice-assistant", "navigate"),
    "open_vision": IntentSpec("/vision", "vision_start_camera"),
    "open_navigation": IntentSpec("/navigation", "navigate"),
    "nav_find_place": IntentSpec("/navigation", "nav_find_place"),
    "nav_repeat_nearby": IntentSpec("/navigation", "nav_repeat_nearby"),
    "nav_repeat_instruction": IntentSpec("/navigation", "nav_repeat_instruction"),
    "nav_pause": IntentSpec("/navigation", "nav_pause"),
    "nav_resume": IntentSpec("/navigation", "nav_resume"),
    "nav_stop": IntentSpec("/navigation", "nav_stop", requires_confirmation=True),
    "nav_where_am_i": IntentSpec("/navigation", "nav_where_am_i"),
    "nav_how_far": IntentSpec("/navigation", "nav_how_far"),
    "nav_select_option": IntentSpec("/navigation", "nav_select_option"),
    "nav_simulate_step": IntentSpec("/navigation", "nav_simulate_step"),
    "vision_start_camera": IntentSpec("/vision", "vision_start_camera"),
    "vision_capture": IntentSpec("/vision", "vision_capture"),
    "vision_flip_camera": IntentSpec("/vision", "vision_flip_camera"),
    "vision_close_camera": IntentSpec("/vision", "vision_close_camera"),
    "vision_read_text": IntentSpec("/vision", "vision_read_text"),
    "vision_identify_object": IntentSpec("/vision", "vision_identify_object"),
    "vision_analyze": IntentSpec("/vision", "vision_analyze"),
    "vision_read_description": IntentSpec("/vision", "vision_read_description"),
    "open_document": IntentSpec("/document-reader", "navigate"),
    "document_upload": IntentSpec("/document-reader", "document_upload"),
    "document_read": IntentSpec("/document-reader", "document_read"),
    "document_next_page": IntentSpec("/document-reader", "document_next_page"),
    "document_prev_page": IntentSpec("/document-reader", "document_prev_page"),
    "document_jump_page": IntentSpec("/document-reader", "document_jump_page"),
    "document_pause": IntentSpec("/document-reader", "document_pause"),
    "document_resume": IntentSpec("/document-reader", "document_resume"),
    "document_repeat_paragraph": IntentSpec("/document-reader", "document_repeat_paragraph"),
    "document_next_paragraph": IntentSpec("/document-reader", "document_next_paragraph"),
    "document_prev_paragraph": IntentSpec("/document-reader", "document_prev_paragraph"),
    "document_read_headings": IntentSpec("/document-reader", "document_read_headings"),
    "document_read_tables": IntentSpec("/document-reader", "document_read_tables"),
    "document_info": IntentSpec("/document-reader", "document_info"),
    "document_summarize": IntentSpec("/document-reader", "document_summarize"),
    "document_ask": IntentSpec("/document-reader", "document_ask"),
    "document_delete": IntentSpec("/document-reader", "document_delete", requires_confirmation=True),
    "open_work": IntentSpec("/work-assistant", "navigate"),
    "work_create_resume": IntentSpec("/work-assistant", "work_create_resume"),
    "work_draft_email": IntentSpec("/work-assistant", "work_draft_email"),
    "work_send_email": IntentSpec("/work-assistant", "work_send_email", requires_confirmation=True),
    "work_show_tasks": IntentSpec("/work-assistant", "work_show_tasks"),
    "work_create_task": IntentSpec("/work-assistant", "work_create_task"),
    "open_settings": IntentSpec("/accessibility-settings", "navigate"),
    "change_language": IntentSpec(None, "set_language"),
    "set_theme_mode": IntentSpec(None, "set_theme_mode"),
    "toggle_high_contrast": IntentSpec(None, "set_high_contrast"),
    "change_font_size": IntentSpec(None, "set_font_scale"),
    "change_speech_rate": IntentSpec(None, "set_speech_rate"),
    "test_speech": IntentSpec(None, "test_speech"),
    "call_contact": IntentSpec(None, "call_contact"),
    "redial_last": IntentSpec(None, "redial_last"),
    "open_emergency_sos": IntentSpec("/emergency-sos", "navigate"),
    "emergency_sos": IntentSpec("/emergency-sos", "emergency_sos", requires_confirmation=True),
    "emergency_stop_sharing": IntentSpec(None, "emergency_stop_sharing"),
    "open_smart_memory": IntentSpec("/smart-memory", "navigate"),
    "memory_save": IntentSpec("/smart-memory", "memory_save", requires_confirmation=True),
    "memory_recall": IntentSpec(None, "memory_recall"),
    "memory_list_recent": IntentSpec("/smart-memory", "memory_list_recent"),
    "memory_read_latest": IntentSpec(None, "memory_read_latest"),
    "memory_update": IntentSpec("/smart-memory", "memory_update", requires_confirmation=True),
    "memory_delete": IntentSpec("/smart-memory", "memory_delete", requires_confirmation=True),
    "memory_delete_range": IntentSpec("/smart-memory", "memory_delete_range", requires_confirmation=True),
    "toggle_continuous_listening": IntentSpec(None, "set_continuous_listening"),
    "toggle_wake_word": IntentSpec(None, "set_wake_word"),
    "explain_current_screen": IntentSpec(None, "explain_current_screen"),
    "confirm_action": IntentSpec(None, "confirm_action"),
    "cancel_action": IntentSpec(None, "cancel_action"),
    "open_history": IntentSpec("/conversation-history", "navigate"),
    "open_profile": IntentSpec("/profile", "navigate"),
    "logout": IntentSpec("/profile", "logout", requires_confirmation=True),
    "stop_speaking": IntentSpec(None, "stop_speaking"),
    "follow_up_repeat": IntentSpec(None, "repeat_last"),
    "help": IntentSpec(None, "help"),
    "general_query": IntentSpec(None, "general_query"),
}


def _contains_any(text: str, phrases: Iterable[str]) -> bool:
    return any(p in text for p in phrases)


def _localize(language: str, en: str, kn: str, hi: str) -> str:
    if language == "kn":
        return kn
    if language == "hi":
        return hi
    return en


def _build_registered_response(
    intent: str,
    response_text: str,
    params: Optional[Dict[str, Any]] = None,
    confidence: float = 0.96,
    used_ai: bool = False,
) -> CommandResponse:
    spec = INTENT_REGISTRY.get(intent, INTENT_REGISTRY["general_query"])
    route = spec.target_route if spec.target_route in ALLOWED_ROUTES else None
    return CommandResponse(
        intent=intent if intent in INTENT_REGISTRY else "general_query",
        response_text=response_text,
        target_route=route,
        action_type=spec.action_type,
        params=params or {},
        requires_confirmation=spec.requires_confirmation,
        confidence=confidence,
        used_ai=used_ai,
    )


def classify_voice_command(
    command: str,
    language: str = "en",
    last_intent: Optional[str] = None,
    current_screen: Optional[str] = None,
    context: Optional[Dict[str, Any]] = None,
) -> CommandResponse:
    """
    Classify voice commands into allowlisted VisionMate intents and validated routes.
    Uses fast deterministic multilingual rules first, falling back to Gemini NLU when ambiguous.
    """
    cleaned = command.strip()
    lower = cleaned.lower()

    if not cleaned:
        return _build_registered_response(
            "help",
            _localize(
                language,
                "I did not hear a command. Please speak again.",
                "ನನಗೆ ಯಾವುದೇ ಆಜ್ಞೆ ಕೇಳಿಸಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಮಾತನಾಡಿ.",
                "मुझे कोई कमांड सुनाई नहीं दी। कृपया फिर से बोलें।",
            ),
            confidence=1.0,
        )

    # Confirm / Cancel voice prompts
    if context and context.get("has_pending_confirmation"):
        if _contains_any(lower, ("yes", "confirm", "proceed", "do it", "okay", "ok", "ಹೌದು", "ದೃಢೀಕರಿಸಿ", "हाँ", "ठीक है", "कन्फर्म")):
            return _build_registered_response(
                "confirm_action",
                _localize(language, "Confirmed.", "ದೃಢೀಕರಿಸಲಾಗಿದೆ.", "पुष्टि हो गई।"),
                confidence=0.99,
            )
        if _contains_any(lower, ("no", "cancel", "stop", "abort", "don't", "do not", "ಬೇಡ", "ರದ್ದು", "नहीं", "रद्द")):
            return _build_registered_response(
                "cancel_action",
                _localize(language, "Action cancelled.", "ಕ್ರಿಯೆಯನ್ನು ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ.", "कार्रवाई रद्द कर दी गई।"),
                confidence=0.99,
            )

    # Contextual screen guidance
    if _contains_any(lower, ("what can i do here", "screen help", "available actions", "ಈ ಪರದೆಯಲ್ಲಿ ಏನು", "ಇಲ್ಲಿ ಏನು ಮಾಡಬಹುದು", "इस स्क्रीन पर", "यहाँ क्या कर सकता")):
        return _build_registered_response(
            "explain_current_screen",
            _localize(language, "Checking actions on this screen.", "ಈ ಪರದೆಯ ಕ್ರಿಯೆಗಳನ್ನು ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ.", "इस स्क्रीन की क्रियाएँ बताई जा रही हैं।"),
        )

    # Navigation: Back & Home
    stripped_punct = lower.rstrip(".!?, ")
    if stripped_punct in ("back", "previous") or _contains_any(
        lower,
        (
            "go back",
            "previous screen",
            "previous page",
            "return to previous screen",
            "return to previous page",
            "return to the previous screen",
            "navigate back",
            "back page",
            "ಹಿಂದಕ್ಕೆ ಹೋಗಿ",
            "ಹಿಂದಿನ ಪರದೆ",
            "ಹಿಂದೆ",
            "ಪಿಛಲಿ",
            "पीछे जाओ",
            "वापस जाओ",
            "पिछला पेज",
            "वापस",
        ),
    ):
        return _build_registered_response(
            "go_back",
            _localize(language, "Going back.", "ಹಿಂದಕ್ಕೆ ಹೋಗಲಾಗುತ್ತಿದೆ.", "पीछे जा रहे हैं।"),
        )

    if _contains_any(lower, ("go to home", "go home", "open home", "open dashboard", "home screen", "dashboard", "ಮುಖಪುಟ", "ಡ್ಯಾಶ್‌ಬೋರ್ಡ್", "होम", "डैशबोर्ड")):
        return _build_registered_response(
            "go_home",
            _localize(language, "Opening Dashboard.", "ಮುಖ್ಯ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ತೆರೆಯಲಾಗುತ್ತಿದೆ.", "डैशबोर्ड खोल रहे हैं।"),
        )

    # Stop speech / Repeat
    if _contains_any(lower, ("stop speaking", "stop reading", "be quiet", "mute", "ನಿಲ್ಲಿಸು", "चुप", "बोलना बंद")):
        return _build_registered_response(
            "stop_speaking",
            _localize(language, "Speech stopped.", "ಧ್ವನಿ ನಿಲ್ಲಿಸಲಾಗಿದೆ.", "आवाज़ रोक दी गई है।"),
        )

    if _contains_any(lower, ("repeat that", "say again", "say that again", "ಮತ್ತೆ ಹೇಳಿ", "दोहराएं")):
        return _build_registered_response(
            "follow_up_repeat",
            _localize(language, "Repeating last response.", "ಕೊನೆಯ ಉತ್ತರವನ್ನು ಮತ್ತೆ ಹೇಳಲಾಗುತ್ತಿದೆ.", "पिछला उत्तर दोहराया जा रहा है।"),
        )

    # Voice Assistant
    if _contains_any(lower, ("voice assistant", "start conversation", "ask the assistant", "ವಾಯ್ಸ್ ಅಸಿಸ್ಟೆಂಟ್", "ಧ್ವನಿ ಸಹಾಯಕ", "वॉइस असिस्टेंट", "बातचीत शुरू")):
        return _build_registered_response(
            "open_voice_assistant",
            _localize(language, "Opening Voice Assistant.", "ಧ್ವನಿ ಸಹಾಯಕವನ್ನು ತೆರೆಯಲಾಗುತ್ತಿದೆ.", "वॉइस असिस्टेंट खोल रहे हैं।"),
        )

    # Emergency SOS & Live Location Sharing (checked before "my location" / "help")
    if _contains_any(
        lower,
        (
            "stop emergency",
            "stop sos",
            "stop location sharing",
            "stop sharing location",
            "stop sharing",
            "cancel emergency",
            "ತುರ್ತು ಹಂಚಿಕೆ ನಿಲ್ಲಿಸಿ",
            "ಲೊಕೇಶನ್ ಹಂಚಿಕೆ ನಿಲ್ಲಿಸಿ",
            "आपातकालीन साझा करना बंद करें",
            "लोकेशन शेयरिंग बंद करें",
        ),
    ):
        return _build_registered_response(
            "emergency_stop_sharing",
            _localize(
                language,
                "Stopping emergency live location sharing.",
                "ತುರ್ತು ಲೈವ್ ಸ್ಥಳ ಹಂಚಿಕೆಯನ್ನು ನಿಲ್ಲಿಸಲಾಗುತ್ತಿದೆ.",
                "आपातकालीन लाइव लोकेशन शेयरिंग बंद की जा रही है।",
            ),
        )

    if _contains_any(
        lower,
        (
            "visionmate emergency",
            "visionmate, emergency",
            "i need help",
            "send my location to my family",
            "send my location",
            "share my live location",
            "emergency sos",
            "sos",
            "ತುರ್ತು ಸಹಾಯ",
            "ನನಗೆ ಸಹಾಯ ಬೇಕು",
            "ಕುಟುಂಬಕ್ಕೆ ಸ್ಥಳ ಕಳುಹಿಸಿ",
            "मुझे मदद चाहिए",
            "परिवार को लोकेशन भेजें",
            "आपातकाल",
        ),
    ) or lower.rstrip(".!?, ") == "emergency":
        return _build_registered_response(
            "emergency_sos",
            _localize(
                language,
                "Emergency SOS requested. Say yes to confirm notifying your trusted family contacts with your live GPS location, or say no to cancel.",
                "ತುರ್ತು SOS ವಿನಂತಿಸಲಾಗಿದೆ. ನಿಮ್ಮ ಕುಟುಂಬದವರಿಗೆ ಲೈವ್ ಸ್ಥಳವನ್ನು ಕಳುಹಿಸಲು ಹೌದು ಎಂದು ಹೇಳಿ, ಅಥವಾ ರದ್ದುಗೊಳಿಸಲು ಬೇಡ ಎಂದು ಹೇಳಿ.",
                "आपातकालीन SOS का अनुरोध किया गया है। अपने परिवार के भरोसेमंद संपर्कों को लाइव लोकेशन भेजने की पुष्टि के लिए हाँ कहें या रद्द करने के लिए नहीं कहें।",
            ),
        )

    if _contains_any(
        lower,
        (
            "open emergency",
            "emergency settings",
            "emergency contacts",
            "sos settings",
            "ತುರ್ತು ಸಂಪರ್ಕಗಳು",
            "आपातकालीन संपर्क",
        ),
    ):
        return _build_registered_response(
            "open_emergency_sos",
            _localize(
                language,
                "Opening Emergency SOS and Trusted Contacts.",
                "ತುರ್ತು SOS ಮತ್ತು ನಂಬಿಕಸ್ಥ ಸಂಪರ್ಕಗಳನ್ನು ತೆರೆಯಲಾಗುತ್ತಿದೆ.",
                "आपातकालीन SOS और विश्वसनीय संपर्क खोल रहे हैं।",
            ),
        )

    # Smart Memory Voice Commands (before generic task / document / general_query)
    if _contains_any(
        lower,
        (
            "open smart memory",
            "smart memory",
            "open my memories",
            "open memories",
            "ಸ್ಮಾರ್ಟ್ ಮೆಮೊರಿ",
            "स्मार्ट मेमोरी",
        ),
    ):
        return _build_registered_response(
            "open_smart_memory",
            _localize(
                language,
                "Opening Smart Memory.",
                "ಸ್ಮಾರ್ಟ್ ಮೆಮೊರಿಯನ್ನು ತೆರೆಯಲಾಗುತ್ತಿದೆ.",
                "स्मार्ट मेमोरी खोल रहे हैं।",
            ),
        )

    if _contains_any(
        lower,
        ("read my latest note", "read latest note", "read my last note", "ಇತ್ತೀಚಿನ ಟಿಪ್ಪಣಿ ಓದಿ", "ताज़ा नोट पढ़ें"),
    ):
        return _build_registered_response(
            "memory_read_latest",
            _localize(
                language,
                "Reading your latest saved memory.",
                "ನಿಮ್ಮ ಇತ್ತೀಚಿನ ಉಳಿಸಿದ ನೆನಪನ್ನು ಓದಲಾಗುತ್ತಿದೆ.",
                "आपका सबसे हाल का सहेजा गया नोट पढ़ा जा रहा है।",
            ),
        )

    if _contains_any(
        lower,
        ("show my recent notes", "recent memories", "recent notes", "ಇತ್ತೀಚಿನ ನೆನಪುಗಳು", "हाल के नोट्स"),
    ):
        return _build_registered_response(
            "memory_list_recent",
            _localize(
                language,
                "Showing your recent saved memories.",
                "ನಿಮ್ಮ ಇತ್ತೀಚಿನ ಉಳಿಸಿದ ನೆನಪುಗಳನ್ನು ತೋರಿಸಲಾಗುತ್ತಿದೆ.",
                "आपकी हाल की सहेजी गई यादें दिखाई जा रही हैं।",
            ),
        )

    if _contains_any(lower, ("delete all notes from last month", "delete last month notes")):
        return _build_registered_response(
            "memory_delete_range",
            _localize(
                language,
                "Do you want to confirm deleting all saved memories from last month?",
                "ಕಳೆದ ತಿಂಗಳ ಎಲ್ಲಾ ಉಳಿಸಿದ ನೆನಪುಗಳನ್ನು ಅಳಿಸಲು ದೃಢೀಕರಿಸುತ್ತೀರಾ?",
                "क्या आप पिछले महीने के सभी सहेजे गए नोट्स हटाने की पुष्टि करते हैं?",
            ),
            params={"dateFilter": "last_month"},
        )

    if re.match(r"^(?:please\s+)?(?:remember|save(?:\s+this(?:\s+information)?)?|note\s+down)\b", lower):
        return _build_registered_response(
            "memory_save",
            _localize(
                language,
                "Preparing to save this memory.",
                "ಈ ನೆನಪನ್ನು ಉಳಿಸಲು ಸಿದ್ಧಪಡಿಸಲಾಗುತ್ತಿದೆ.",
                "इस जानकारी को सहेजने की तैयारी की जा रही है।",
            ),
            params={"utterance": cleaned},
        )

    # Voice-controlled Contact Calling & Redial
    if _contains_any(
        lower,
        (
            "redial last number",
            "redial last",
            "redial",
            "call last number",
            "ಮರುಕರೆ ಮಾಡಿ",
            "ಕೊನೆಯ ಸಂಖ್ಯೆಗೆ ಕರೆ",
            "पिछला नंबर दोबारा",
            "रीडायल",
        ),
    ):
        return _build_registered_response(
            "redial_last",
            _localize(
                language,
                "Checking last dialed number.",
                "ಕೊನೆಯ ಕರೆ ಸಂಖ್ಯೆಯನ್ನು ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ.",
                "पिछले डायल किए गए नंबर की जाँच की जा रही है।",
            ),
        )

    call_match = re.match(
        r"^(?:please\s+)?(?:call|dial|phone|ring)\s+(?:my\s+)?(.+?)[.!?]*$",
        cleaned,
        re.IGNORECASE,
    )
    if call_match:
        contact_query = (call_match.group(1) or "").strip()
        if contact_query:
            return _build_registered_response(
                "call_contact",
                _localize(
                    language,
                    f"Searching contacts for {contact_query}.",
                    f"{contact_query} ಸಂಪರ್ಕವನ್ನು ಹುಡುಕಲಾಗುತ್ತಿದೆ.",
                    f"{contact_query} को संपर्कों में खोजा जा रहा है।",
                ),
                params={"contactQuery": contact_query},
            )

    # Smart Voice Navigation commands
    if _contains_any(lower, ("where am i", "current location", "my location", "ನಾನು ಎಲ್ಲಿದ್ದೇನೆ", "मैं कहाँ हूँ")):
        return _build_registered_response(
            "nav_where_am_i",
            _localize(language, "Checking your current location.", "ನಿಮ್ಮ ಪ್ರಸ್ತುತ ಸ್ಥಳವನ್ನು ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ.", "आपका वर्तमान स्थान जाँचा जा रहा है।"),
        )

    if _contains_any(lower, ("how far is my destination", "how far", "remaining distance", "distance left", "ಎಷ್ಟು ದೂರ", "कितनी दूर")):
        return _build_registered_response(
            "nav_how_far",
            _localize(language, "Checking remaining walking distance.", "ಉಳಿದ ದೂರವನ್ನು ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ.", "शेष पैदल दूरी जाँची जा रही है।"),
        )

    if _contains_any(lower, ("repeat the last direction", "repeat last direction", "repeat direction", "repeat instruction", "ಹಿಂದಿನ ದಿಕ್ಕನ್ನು ಮತ್ತೆ ಹೇಳಿ", "पिछला निर्देश दोहराएं")):
        return _build_registered_response(
            "nav_repeat_instruction",
            _localize(language, "Repeating the last direction.", "ಕೊನೆಯ ದಿಕ್ಕಿನ ಸೂಚನೆಯನ್ನು ಮತ್ತೆ ಹೇಳಲಾಗುತ್ತಿದೆ.", "पिछला दिशा निर्देश दोहराया जा रहा है।"),
        )

    if _contains_any(lower, ("stop navigation", "end navigation", "cancel navigation", "ನ್ಯಾವಿಗೇಷನ್ ನಿಲ್ಲಿಸಿ", "नेविगेशन बंद करो")):
        return _build_registered_response(
            "nav_stop",
            _localize(language, "Are you sure you want to stop navigation?", "ನೀವು ನ್ಯಾವಿಗೇಷನ್ ನಿಲ್ಲಿಸಲು ಖಚಿತವಾಗಿದ್ದೀರಾ?", "क्या आप वाकई नेविगेशन रोकना चाहते हैं?"),
        )

    if _contains_any(lower, ("pause navigation", "pause instructions", "ನ್ಯಾವಿಗೇಷನ್ ವಿರಾಮ", "नेविगेशन रोकें")):
        return _build_registered_response(
            "nav_pause",
            _localize(language, "Pausing spoken navigation instructions.", "ಧ್ವನಿ ನ್ಯಾವಿಗೇಷನ್ ಸೂಚನೆಗಳನ್ನು ವಿರಾಮಗೊಳಿಸಲಾಗುತ್ತಿದೆ.", "नेविगेशन निर्देश रोके जा रहे हैं।"),
        )

    if _contains_any(lower, ("resume navigation", "resume instructions", "ನ್ಯಾವಿಗೇಷನ್ ಮುಂದುವರಿಸಿ", "नेविगेशन जारी रखें")):
        return _build_registered_response(
            "nav_resume",
            _localize(language, "Resuming spoken navigation instructions.", "ನ್ಯಾವಿಗೇಷನ್ ಸೂಚನೆಗಳನ್ನು ಮುಂದುವರಿಸಲಾಗುತ್ತಿದೆ.", "नेविगेशन निर्देश फिर से शुरू किए जा रहे हैं।"),
        )

    if _contains_any(lower, ("repeat nearby places", "repeat nearby results", "repeat nearby", "ಹತ್ತಿರದ ಸ್ಥಳಗಳನ್ನು ಮತ್ತೆ ಹೇಳಿ", "पास के स्थान दोहराएं")):
        return _build_registered_response(
            "nav_repeat_nearby",
            _localize(language, "Repeating nearby places.", "ಹತ್ತಿರದ ಸ್ಥಳಗಳನ್ನು ಮತ್ತೆ ಹೇಳಲಾಗುತ್ತಿದೆ.", "पास के स्थान दोहराए जा रहे हैं।"),
        )

    if _contains_any(lower, ("nearest available place", "nearest place", "closest place", "closest available place", "ಅತ್ಯಂತ ಹತ್ತಿರದ ಸ್ಥಳ", "सबसे नजदीकी स्थान")):
        return _build_registered_response(
            "nav_find_place",
            _localize(language, "Checking the nearest available place around you.", "ನಿಮ್ಮ ಸುತ್ತಮುತ್ತಲಿನ ಅತ್ಯಂತ ಹತ್ತಿರದ ಸ್ಥಳವನ್ನು ಹುಡುಕಲಾಗುತ್ತಿದೆ.", "आपके आसपास सबसे नजदीकी स्थान खोजा जा रहा है।"),
            params={"query": "nearest_available"},
        )

    nav_place_match = re.match(
        r"^(?:take\s+me\s+to|navigate\s+to|find(?:\s+the)?\s+nearest|find\s+nearby|show\s+nearby|search(?:\s+for)?\s+(?:nearest|nearby)|nearby|directions\s+to)\s+(.+)$",
        cleaned,
        re.IGNORECASE,
    )
    if (
        nav_place_match
        and nav_place_match.group(1).strip()
        and not _contains_any(lower, ("camera", "ai vision", "vision", "document", "pdf", "settings", "dashboard", "home"))
    ):
        target = nav_place_match.group(1).strip()
        return _build_registered_response(
            "nav_find_place",
            _localize(language, f"Searching nearby destinations for {target}.", f"{target} ಗಾಗಿ ಹತ್ತಿರದ ಸ್ಥಳಗಳನ್ನು ಹುಡುಕಲಾಗುತ್ತಿದೆ.", f"{target} के लिए नजदीकी स्थान खोजे जा रहे हैं।"),
            params={"query": target},
        )

    if (
        not _contains_any(lower, ("camera", "ai vision", "vision", "document", "pdf", "settings", "dashboard", "home", "ಕ್ಯಾಮೆರಾ", "ಡಾಕ್ಯುಮೆಂಟ್", "ಸೆಟ್ಟಿಂಗ್ಸ್", "कैमरा", "दस्तावेज़", "सेटिंग्स"))
        and _contains_any(lower, ("ಹತ್ತಿರದ", "ಕರೆದೊಯ್ಯಿರಿ", "ದಾರಿ ತೋರಿಸಿ", "ಆಸ್ಪತ್ರೆ", "ಬಸ್ ನಿಲ್ದಾಣ", "नजदीकी", "ले चलो", "रास्ता बताओ", "अस्पताल", "बस स्टॉप"))
    ):
        return _build_registered_response(
            "nav_find_place",
            _localize(language, f"Searching nearby destinations for {cleaned}.", f"{cleaned} ಗಾಗಿ ಹತ್ತಿರದ ಸ್ಥಳಗಳನ್ನು ಹುಡುಕಲಾಗುತ್ತಿದೆ.", f"{cleaned} के लिए नजदीकी स्थान खोजे जा रहे हैं।"),
            params={"query": cleaned},
        )

    if _contains_any(lower, ("smart navigation", "voice navigation", "open navigation", "open map", "walking navigation", "ನ್ಯಾವಿಗೇಷನ್", "नेविगेशन", "नक्शा")):
        return _build_registered_response(
            "open_navigation",
            _localize(language, "Opening Smart Voice Navigation.", "ಸ್ಮಾರ್ಟ್ ವಾಯ್ಸ್ ನ್ಯಾವಿಗೇಷನ್ ತೆರೆಯಲಾಗುತ್ತಿದೆ.", "स्मार्ट वॉइस नेविगेशन खोल रहे हैं।"),
        )

    # AI Vision commands
    if _contains_any(lower, ("capture photo", "take photo", "take a photo", "take a picture", "snap photo", "click photo", "ಫೋಟೋ ತೆಗೆಯಿರಿ", "फोटो लो", "तस्वीर लो")):
        return _build_registered_response(
            "vision_capture",
            _localize(language, "Capturing photo.", "ಫೋಟೋ ತೆಗೆಯಲಾಗುತ್ತಿದೆ.", "फोटो खींचा जा रहा है।"),
        )

    if _contains_any(lower, ("flip camera", "switch camera", "front camera", "back camera", "ಕ್ಯಾಮೆರಾ ಬದಲಿಸಿ", "कैमरा बदलो")):
        return _build_registered_response(
            "vision_flip_camera",
            _localize(language, "Switching camera.", "ಕ್ಯಾಮೆರಾ ಬದಲಾಯಿಸಲಾಗುತ್ತಿದೆ.", "कैमरा बदला जा रहा है।"),
        )

    if _contains_any(lower, ("close camera", "stop camera", "ಕ್ಯಾಮೆರಾ ಮುಚ್ಚಿ", "कैमरा बंद करो")):
        return _build_registered_response(
            "vision_close_camera",
            _localize(language, "Closing camera.", "ಕ್ಯಾಮೆರಾ ಮುಚ್ಚಲಾಗುತ್ತಿದೆ.", "कैमरा बंद किया जा रहा है।"),
        )

    if _contains_any(lower, ("read text", "read label", "read sign", "scan text", "ಪಠ್ಯ ಓದಿ", "टेक्स्ट पढ़ें")):
        return _build_registered_response(
            "vision_read_text",
            _localize(language, "Reading visible text.", "ಪಠ್ಯವನ್ನು ಓದಲಾಗುತ್ತಿದೆ.", "दिखाई देने वाला टेक्स्ट पढ़ा जा रहा है।"),
        )

    if _contains_any(lower, ("identify object", "identify this", "what object is this", "ವಸ್ತು ಗುರುತಿಸಿ", "वस्तु पहचानो")):
        return _build_registered_response(
            "vision_identify_object",
            _localize(language, "Identifying item.", "ವಸ್ತುವನ್ನು ಗುರುತಿಸಲಾಗುತ್ತಿದೆ.", "वस्तु की पहचान की जा रही है।"),
        )

    if _contains_any(lower, ("read the image description", "read description", "repeat description", "ಚಿತ್ರದ ವಿವರಣೆ ಓದಿ", "विवरण पढ़ें")):
        return _build_registered_response(
            "vision_read_description",
            _localize(language, "Reading image description.", "ಚಿತ್ರದ ವಿವರಣೆಯನ್ನು ಓದಲಾಗುತ್ತಿದೆ.", "चित्र का विवरण पढ़ा जा रहा है।"),
        )

    if _contains_any(lower, ("analyze this image", "describe this image", "describe this picture", "describe my surroundings", "describe surroundings", "tell me what is around me", "what's in front of me", "what is in front of me", "what do you see", "ಚಿತ್ರವನ್ನು ವಿಶ್ಲೇಷಿಸಿ", "ಸುತ್ತಮುತ್ತ", "क्या है मेरे सामने", "आसपास क्या है")):
        return _build_registered_response(
            "vision_analyze",
            _localize(language, "Opening AI Vision to analyze your image.", "ಚಿತ್ರವನ್ನು ವಿಶ್ಲೇಷಿಸಲು AI ವಿಷನ್ ತೆರೆಯಲಾಗುತ್ತಿದೆ.", "चित्र का विश्लेषण करने के लिए AI विज़न खोल रहे हैं।"),
        )

    if _contains_any(lower, ("ai vision", "start camera", "open camera", "take me to the camera", "visual assistance", "ವಿಷನ್", "ಕ್ಯಾಮೆರಾ", "एआई विज़न", "विज़न", "कैमरा")):
        return _build_registered_response(
            "open_vision",
            _localize(language, "AI Vision is ready. You can describe an image.", "AI ವಿಷನ್ ಸಿದ್ಧವಾಗಿದೆ. ನೀವು ಚಿತ್ರವನ್ನು ವಿವರಿಸಬಹುದು.", "AI विज़न तैयार है। आप किसी चित्र का विवरण सुन सकते हैं।"),
        )

    # Document Assistant commands
    page_jump_match = re.search(r"(?:go\s+to|jump\s+to|open|read)\s+page\s+(\d+)", lower)
    if page_jump_match:
        page_num = int(page_jump_match.group(1))
        return _build_registered_response(
            "document_jump_page",
            _localize(language, f"Jumping to page {page_num}.", f"ಪುಟ {page_num} ಕ್ಕೆ ಹೋಗಲಾಗುತ್ತಿದೆ.", f"पेज {page_num} पर जा रहे हैं।"),
            params={"pageNumber": page_num},
        )

    if _contains_any(lower, ("next page", "ಮುಂದಿನ ಪುಟ", "अगला पेज")):
        return _build_registered_response(
            "document_next_page",
            _localize(language, "Moving to next page.", "ಮುಂದಿನ ಪುಟಕ್ಕೆ ಹೋಗಲಾಗುತ್ತಿದೆ.", "अगले पेज पर जा रहे हैं।"),
        )

    if _contains_any(lower, ("previous page", "last page", "ಹಿಂದಿನ ಪುಟ", "पिछला पेज")):
        return _build_registered_response(
            "document_prev_page",
            _localize(language, "Moving to previous page.", "ಹಿಂದಿನ ಪುಟಕ್ಕೆ ಹೋಗಲಾಗುತ್ತಿದೆ.", "पिछले पेज पर जा रहे हैं।"),
        )

    if _contains_any(lower, ("pause reading", "pause document", "pause", "ವಿರಾಮ", "रोकें")):
        return _build_registered_response(
            "document_pause",
            _localize(language, "Reading paused.", "ಓದುವಿಕೆ ವಿರಾಮಗೊಳಿಸಲಾಗಿದೆ.", "पढ़ना रोका गया है।"),
        )

    if _contains_any(lower, ("resume reading", "continue reading", "resume", "ಮುಂದುವರಿಸಿ", "जारी रखें")):
        return _build_registered_response(
            "document_resume",
            _localize(language, "Resuming reading.", "ಓದುವಿಕೆ ಮುಂದುವರಿಸಲಾಗುತ್ತಿದೆ.", "पढ़ना जारी रखा जा रहा है।"),
        )

    if _contains_any(lower, ("repeat paragraph", "repeat this paragraph", "ಪ್ಯಾರಾ ಮತ್ತೆ ಹೇಳಿ", "पैराग्राफ दोहराएं")):
        return _build_registered_response(
            "document_repeat_paragraph",
            _localize(language, "Repeating current paragraph.", "ಪ್ರಸ್ತುತ ಪ್ಯಾರಾವನ್ನು ಮತ್ತೆ ಓದಲಾಗುತ್ತಿದೆ.", "वर्तमान पैराग्राफ दोहराया जा रहा है।"),
        )

    if _contains_any(lower, ("next paragraph", "ಮುಂದಿನ ಪ್ಯಾರಾ", "अगला पैराग्राफ")):
        return _build_registered_response(
            "document_next_paragraph",
            _localize(language, "Moving to next paragraph.", "ಮುಂದಿನ ಪ್ಯಾರಾಕ್ಕೆ ಹೋಗಲಾಗುತ್ತಿದೆ.", "अगले पैराग्राफ पर जा रहे हैं।"),
        )

    if _contains_any(lower, ("previous paragraph", "ಹಿಂದಿನ ಪ್ಯಾರಾ", "पिछला पैराग्राफ")):
        return _build_registered_response(
            "document_prev_paragraph",
            _localize(language, "Moving to previous paragraph.", "ಹಿಂದಿನ ಪ್ಯಾರಾಕ್ಕೆ ಹೋಗಲಾಗುತ್ತಿದೆ.", "पिछले पैराग्राफ पर जा रहे हैं।"),
        )

    if _contains_any(lower, ("read headings", "list headings", "document headings", "ಶೀರ್ಷಿಕೆಗಳು", "हेडिंग पढ़ें")):
        return _build_registered_response(
            "document_read_headings",
            _localize(language, "Reading document headings.", "ಡಾಕ್ಯುಮೆಂಟ್ ಶೀರ್ಷಿಕೆಗಳನ್ನು ಓದಲಾಗುತ್ತಿದೆ.", "दस्तावेज़ की हेडिंग पढ़ी जा रही हैं।"),
        )

    if _contains_any(lower, ("read tables", "read table", "ಕೋಷ್ಟಕಗಳು", "तालिका पढ़ें")):
        return _build_registered_response(
            "document_read_tables",
            _localize(language, "Reading document tables.", "ಡಾಕ್ಯುಮೆಂಟ್ ಕೋಷ್ಟಕಗಳನ್ನು ಓದಲಾಗುತ್ತಿದೆ.", "दस्तावेज़ की तालिकाएँ पढ़ी जा रही हैं।"),
        )

    if _contains_any(lower, ("what document", "document details", "document info", "which document", "ಯಾವ ಡಾಕ್ಯುಮೆಂಟ್", "कौन सा दस्तावेज़")):
        return _build_registered_response(
            "document_info",
            _localize(language, "Checking loaded document details.", "ಲೋಡ್ ಆದ ಡಾಕ್ಯುಮೆಂಟ್ ವಿವರ ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ.", "लोड किए गए दस्तावेज़ का विवरण जाँचा जा रहा है।"),
        )

    if _contains_any(lower, ("delete document", "remove document", "clear document", "ಡಾಕ್ಯುಮೆಂಟ್ ಅಳಿಸಿ", "दस्तावेज़ हटाएं")):
        return _build_registered_response(
            "document_delete",
            _localize(language, "Are you sure you want to remove the current document?", "ಪ್ರಸ್ತುತ ಡಾಕ್ಯುಮೆಂಟ್ ಅನ್ನು ಅಳಿಸಲು ನೀವು ಖಚಿತವಾಗಿ ಬಯಸುವಿರಾ?", "क्या आप वाकई वर्तमान दस्तावेज़ हटाना चाहते हैं?"),
        )

    if _contains_any(lower, ("ask a question about my document", "ask about document", "question about my document", "ಡಾಕ್ಯುಮೆಂಟ್ ಬಗ್ಗೆ ಪ್ರಶ್ನೆ", "दस्तावेज़ के बारे में प्रश्न")):
        return _build_registered_response(
            "document_ask",
            _localize(language, "Opening Document Assistant for your question.", "ನಿಮ್ಮ ಪ್ರಶ್ನೆಗಾಗಿ ಡಾಕ್ಯುಮೆಂಟ್ ಸಹಾಯಕ ತೆರೆಯಲಾಗುತ್ತಿದೆ.", "आपके प्रश्न के लिए डॉक्यूमेंट असिस्टेंट खोल रहे हैं।"),
            params={"question": cleaned},
        )

    if _contains_any(lower, ("summarize this document", "summarize my document", "document summary", "ಡಾಕ್ಯುಮೆಂಟ್ ಸಾರಾಂಶ", "दस्तावेज़ का सारांश")):
        return _build_registered_response(
            "document_summarize",
            _localize(language, "Opening Document Assistant to summarize your document.", "ಸಾರಾಂಶಕ್ಕಾಗಿ ಡಾಕ್ಯುಮೆಂಟ್ ಸಹಾಯಕ ತೆರೆಯಲಾಗುತ್ತಿದೆ.", "सारांश के लिए डॉक्यूमेंट असिस्टेंट खोल रहे हैं।"),
        )

    if _contains_any(lower, ("read my pdf", "read this document", "read my document", "read pdf", "ಪಿಡಿಎಫ್ ಓದಿ", "ಡಾಕ್ಯುಮೆಂಟ್ ಓದಿ", "पीडीएफ पढ़ें", "दस्तावेज़ पढ़ें")):
        return _build_registered_response(
            "document_read",
            _localize(language, "Checking your document to read aloud.", "ಓದಲು ನಿಮ್ಮ ಡಾಕ್ಯುಮೆಂಟ್ ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ.", "पढ़ने के लिए आपका दस्तावेज़ जाँचा जा रहा है।"),
        )

    if _contains_any(lower, ("upload a document", "pick a document", "select a document", "choose a document", "scan document", "ಡಾಕ್ಯುಮೆಂಟ್ ಅಪ್‌ಲೋಡ್", "दस्तावेज़ अपलोड")):
        return _build_registered_response(
            "document_upload",
            _localize(language, "Opening Document Assistant to choose a file.", "ಫೈಲ್ ಆಯ್ಕೆಮಾಡಲು ಡಾಕ್ಯುಮೆಂಟ್ ಸಹಾಯಕ ತೆರೆಯಲಾಗುತ್ತಿದೆ.", "फ़ाइल चुनने के लिए डॉक्यूमेंट असिस्टेंट खोल रहे हैं।"),
        )

    if _contains_any(lower, ("document assistant", "document reader", "pdf", "ocr", "ಡಾಕ್ಯುಮೆಂಟ್", "डॉक्यूमेंट", "दस्तावेज़")):
        return _build_registered_response(
            "open_document",
            _localize(language, "Opening Document Assistant.", "ಡಾಕ್ಯುಮೆಂಟ್ ಸಹಾಯಕವನ್ನು ತೆರೆಯಲಾಗುತ್ತಿದೆ.", "डॉक्यूमेंट असिस्टेंट खोल रहे हैं।"),
        )

    # Work Assistant commands
    task_match = re.match(r"^(?:add|create|new|make)\s+(?:a\s+)?(?:new\s+)?task(?:\s+to|\s*:)?\s*(.*)$", cleaned, re.IGNORECASE)
    if task_match:
        task_title = (task_match.group(1) or "").strip()
        return _build_registered_response(
            "work_create_task",
            _localize(
                language,
                f'Creating task "{task_title}".' if task_title else "Opening Work Assistant to create a new task.",
                "ಹೊಸ ಕಾರ್ಯಕ್ಕಾಗಿ ವರ್ಕ್ ಅಸಿಸ್ಟೆಂಟ್ ತೆರೆಯಲಾಗುತ್ತಿದೆ.",
                "नए कार्य के लिए वर्क असिस्टेंट खोल रहे हैं।",
            ),
            params={"title": task_title} if task_title else {},
        )

    if _contains_any(lower, ("send email", "send this email", "ಇಮೇಲ್ ಕಳುಹಿಸಿ", "ईमेल भेजें")):
        return _build_registered_response(
            "work_send_email",
            _localize(language, "Do you want to confirm opening your email app with this draft?", "ಈ ಕರಡಿನೊಂದಿಗೆ ಇಮೇಲ್ ಆಪ್ ತೆರೆಯಲು ನೀವು ದೃಢೀಕರಿಸುತ್ತೀರಾ?", "क्या आप इस ड्राफ्ट के साथ ईमेल ऐप खोलने की पुष्टि करते हैं?"),
        )

    if _contains_any(lower, ("create my resume", "create resume", "make resume", "build resume", "resume", "ರೆಸ್ಯೂಮ್", "रिज़्यूमे")):
        return _build_registered_response(
            "work_create_resume",
            _localize(language, "Opening Work Assistant resume builder.", "ರೆಸ್ಯೂಮ್ ನಿರ್ಮಾಣಕ್ಕಾಗಿ ವರ್ಕ್ ಅಸಿಸ್ಟೆಂಟ್ ತೆರೆಯಲಾಗುತ್ತಿದೆ.", "रिज़्यूमे बनाने के लिए वर्क असिस्टेंट खोल रहे हैं।"),
        )

    if _contains_any(lower, ("draft an email", "write an email", "compose email", "email draft", "ಇಮೇಲ್", "ईमेल")):
        return _build_registered_response(
            "work_draft_email",
            _localize(language, "Opening Work Assistant email drafter.", "ಇಮೇಲ್ ಬರೆಯಲು ವರ್ಕ್ ಅಸಿಸ್ಟೆಂಟ್ ತೆರೆಯಲಾಗುತ್ತಿದೆ.", "ईमेल ड्राफ्ट करने के लिए वर्क असिस्टेंट खोल रहे हैं।"),
        )

    if _contains_any(lower, ("show my tasks", "read my tasks", "list tasks", "tasks", "ಕಾರ್ಯಗಳು", "मेरे कार्य")):
        return _build_registered_response(
            "work_show_tasks",
            _localize(language, "Opening your tasks.", "ನಿಮ್ಮ ಕಾರ್ಯಗಳನ್ನು ತೆರೆಯಲಾಗುತ್ತಿದೆ.", "आपके कार्य खोल रहे हैं।"),
        )

    if _contains_any(lower, ("work assistant", "ವರ್ಕ್ ಅಸಿಸ್ಟೆಂಟ್", "वर्क असिस्टेंट")):
        return _build_registered_response(
            "open_work",
            _localize(language, "Opening Professional Work Assistant.", "ಪ್ರೊಫೆಷನಲ್ ವರ್ಕ್ ಅಸಿಸ್ಟೆಂಟ್ ತೆರೆಯಲಾಗುತ್ತಿದೆ.", "प्रोफेशनल वर्क असिस्टेंट खोल रहे हैं।"),
        )

    # Settings & Accessibility adjustments
    if _contains_any(lower, ("dark mode", "ಡಾರ್ಕ್ ಮೋಡ್", "डार्क मोड")):
        return _build_registered_response(
            "set_theme_mode",
            _localize(language, "Dark mode enabled.", "ಡಾರ್ಕ್ ಮೋಡ್ ಸಕ್ರಿಯಗೊಳಿಸಲಾಗಿದೆ.", "डार्क मोड चालू कर दिया गया है।"),
            params={"themeMode": "dark"},
        )

    if _contains_any(lower, ("light mode", "ಲೈಟ್ ಮೋಡ್", "लाइट मोड")):
        return _build_registered_response(
            "set_theme_mode",
            _localize(language, "Light mode enabled.", "ಲೈಟ್ ಮೋಡ್ ಸಕ್ರಿಯಗೊಳಿಸಲಾಗಿದೆ.", "लाइट मोड चालू कर दिया गया है।"),
            params={"themeMode": "light"},
        )

    if _contains_any(lower, ("test speech", "test voice", "ಧ್ವನಿ ಪರೀಕ್ಷಿಸಿ", "आवाज़ की जाँच")):
        return _build_registered_response(
            "test_speech",
            _localize(
                language,
                "Testing speech playback.",
                "ಧ್ವನಿ ವೇಗವನ್ನು ಪರೀಕ್ಷಿಸಲಾಗುತ್ತಿದೆ.",
                "बोलने की गति की जाँच की जा रही है।",
            ),
        )

    explicit_rate_match = re.search(
        r"(0\.75|1\.75|1\.25|2(?:\.0)?|1(?:\.0)?)\s*x?\b",
        lower,
    )
    if (
        explicit_rate_match
        and _contains_any(lower, ("speech", "rate", "speed", "voice", "ವೇಗ", "गति"))
    ) or _contains_any(
        lower,
        (
            "maximum speed",
            "max speed",
            "slightly fast",
            "speech rate to",
            "speech speed to",
        ),
    ):
        target_rate = 1.25
        if explicit_rate_match:
            parsed_num = float(explicit_rate_match.group(1))
            if parsed_num in (0.75, 1.0, 1.25, 1.75, 2.0):
                target_rate = int(parsed_num) if parsed_num in (1.0, 2.0) else parsed_num
        elif _contains_any(lower, ("maximum", "max speed")):
            target_rate = 2
        elif "slightly fast" in lower:
            target_rate = 1.25
        elif "faster" in lower:
            target_rate = 1.75
        elif "normal" in lower:
            target_rate = 1
        elif "slow" in lower:
            target_rate = 0.75
        rate_label = "2x" if target_rate == 2 else ("1x" if target_rate == 1 else f"{target_rate}x")
        return _build_registered_response(
            "change_speech_rate",
            _localize(
                language,
                f"Speech rate changed to {rate_label}.",
                f"ಧ್ವನಿ ವೇಗವನ್ನು {rate_label} ಗೆ ಬದಲಾಯಿಸಲಾಗಿದೆ.",
                f"बोलने की गति {rate_label} पर बदल दी गई है।",
            ),
            params={"speechRate": target_rate},
        )

    if _contains_any(lower, ("increase speech volume", "faster speech", "speech speed", "increase speech rate", "voice settings", "ಸ್ಪೀಚ್", "ವೇಗ", "आवाज़ तेज", "वॉइस सेटिंग्स")):
        if _contains_any(lower, ("volume", "increase", "faster", "up", "ಹೆಚ್ಚಿಸಿ", "बढ़ाएं", "तेज")):
            return _build_registered_response(
                "change_speech_rate",
                _localize(language, "Opening Voice Settings and adjusting speech playback.", "ಧ್ವನಿ ಸೆಟ್ಟಿಂಗ್ಸ್ ಸರಿಹೊಂದಿಸಲಾಗುತ್ತಿದೆ.", "वॉइस सेटिंग्स और बोलने की गति बदली जा रही है।"),
                params={"direction": "up"},
            )
        return _build_registered_response(
            "open_settings",
            _localize(language, "Opening Voice and Accessibility Settings.", "ಧ್ವನಿ ಮತ್ತು ಪ್ರವೇಶಿಸುವಿಕೆ ಸೆಟ್ಟಿಂಗ್ಸ್ ತೆರೆಯಲಾಗುತ್ತಿದೆ.", "वॉइस और एक्सेसिबिलिटी सेटिंग्स खोल रहे हैं।"),
        )

    if _contains_any(lower, ("kannada", "ಕನ್ನಡ")) and _contains_any(lower, ("language", "change", "switch", "ಭಾಷೆ", "ಬದಲಾಯಿಸಿ")):
        return _build_registered_response(
            "change_language",
            "ಭಾಷೆಯನ್ನು ಕನ್ನಡಕ್ಕೆ ಬದಲಾಯಿಸಲಾಗಿದೆ.",
            params={"language": "kn"},
        )

    if _contains_any(lower, ("hindi", "हिन्दी", "हिंदी")) and _contains_any(lower, ("language", "change", "switch", "भाषा", "बदलें")):
        return _build_registered_response(
            "change_language",
            "भाषा को हिन्दी में बदल दिया गया है।",
            params={"language": "hi"},
        )

    if _contains_any(lower, ("english", "ಇಂಗ್ಲಿಷ್", "अंग्रेजी", "अंग्रेज़ी")) and _contains_any(lower, ("language", "change", "switch", "ಭಾಷೆ", "भाषा")):
        return _build_registered_response(
            "change_language",
            "Language switched to English.",
            params={"language": "en"},
        )

    if _contains_any(lower, ("change language", "switch language", "ಭಾಷೆ ಬದಲಾಯಿಸಿ", "भाषा बदलें")):
        return _build_registered_response(
            "open_settings",
            _localize(language, "Opening Settings so you can choose English, Kannada, or Hindi.", "ಭಾಷೆ ಆಯ್ಕೆಗಾಗಿ ಸೆಟ್ಟಿಂಗ್ಸ್ ತೆರೆಯಲಾಗುತ್ತಿದೆ.", "भाषा चुनने के लिए सेटिंग्स खोल रहे हैं।"),
            params={"section": "language"},
        )

    if _contains_any(lower, ("high contrast", "ಹೈ ಕಾಂಟ್ರಾಸ್ಟ್", "हाई कंट्रास्ट")):
        enabled = not _contains_any(lower, ("off", "disable", "ಬೇಡ", "बंद"))
        return _build_registered_response(
            "toggle_high_contrast",
            _localize(
                language,
                "High contrast enabled." if enabled else "High contrast disabled.",
                "ಹೈ ಕಾಂಟ್ರಾಸ್ಟ್ ಆನ್ ಮಾಡಲಾಗಿದೆ." if enabled else "ಹೈ ಕಾಂಟ್ರಾಸ್ಟ್ ಆಫ್ ಮಾಡಲಾಗಿದೆ.",
                "हाई कंट्रास्ट चालू किया गया।" if enabled else "हाई कंट्रास्ट बंद किया गया।",
            ),
            params={"enabled": enabled},
        )

    if _contains_any(lower, ("larger text", "bigger text", "increase font", "make it larger", "ಪಠ್ಯ ದೊಡ್ಡ", "टेक्स्ट बड़ा")) or (
        last_intent == "change_font_size" and "larger" in lower
    ):
        return _build_registered_response(
            "change_font_size",
            _localize(language, "Increasing text size.", "ಪಠ್ಯದ ಗಾತ್ರ ಹೆಚ್ಚಿಸಲಾಗುತ್ತಿದೆ.", "टेक्स्ट का आकार बढ़ाया जा रहा है।"),
            params={"direction": "up"},
        )

    if _contains_any(lower, ("smaller text", "decrease font", "make it smaller", "ಪಠ್ಯ ಚಿಕ್ಕ", "टेक्स्ट छोटा")):
        return _build_registered_response(
            "change_font_size",
            _localize(language, "Decreasing text size.", "ಪಠ್ಯದ ಗಾತ್ರ ಕಡಿಮೆ ಮಾಡಲಾಗುತ್ತಿದೆ.", "टेक्स्ट का आकार छोटा किया जा रहा है।"),
            params={"direction": "down"},
        )

    if _contains_any(lower, ("settings", "accessibility", "preferences", "ಸೆಟ್ಟಿಂಗ್ಸ್", "सेटिंग्स")):
        return _build_registered_response(
            "open_settings",
            _localize(language, "Opening Accessibility Settings.", "ಪ್ರವೇಶಿಸುವಿಕೆ ಸೆಟ್ಟಿಂಗ್ಸ್ ತೆರೆಯಲಾಗುತ್ತಿದೆ.", "एक्सेसिबिलिटी सेटिंग्स खोल रहे हैं।"),
        )

    # History, Profile, Logout
    if _contains_any(lower, ("history", "past chats", "conversations", "ಇತಿಹಾಸ", "इतिहास")):
        return _build_registered_response(
            "open_history",
            _localize(language, "Opening Conversation History.", "ಸಂಭಾಷಣೆ ಇತಿಹಾಸವನ್ನು ತೆರೆಯಲಾಗುತ್ತಿದೆ.", "बातचीत का इतिहास खोल रहे हैं।"),
        )

    if _contains_any(lower, ("log out", "logout", "sign out", "ಲಾಗ್ ಔಟ್", "लॉग आउट")):
        return _build_registered_response(
            "logout",
            _localize(language, "Do you want to sign out of VisionMate?", "ನೀವು VisionMate ನಿಂದ ಲಾಗ್ ಔಟ್ ಆಗಲು ಬಯಸುವಿರಾ?", "क्या आप VisionMate से लॉग आउट करना चाहते हैं?"),
        )

    if _contains_any(lower, ("profile", "my account", "ಪ್ರೊಫೈಲ್", "प्रोफ़ाइल")):
        return _build_registered_response(
            "open_profile",
            _localize(language, "Opening Profile.", "ಪ್ರೊಫೈಲ್ ತೆರೆಯಲಾಗುತ್ತಿದೆ.", "प्रोफ़ाइल खोल रहे हैं।"),
        )

    if _contains_any(lower, ("help", "commands", "what can you do", "ಸಹಾಯ", "मदद")):
        return _build_registered_response(
            "help",
            _localize(
                language,
                "Say commands like Open AI Vision, Open document assistant, Read my PDF, Create my resume, Draft an email, Open settings, Go back, Go to home, or What can I do here.",
                "AI Vision ತೆರೆಯಿರಿ, ಡಾಕ್ಯುಮೆಂಟ್ ಸಹಾಯಕ ತೆರೆಯಿರಿ, ಸೆಟ್ಟಿಂಗ್ಸ್ ತೆರೆಯಿರಿ, ಅಥವಾ ಹಿಂದಕ್ಕೆ ಹೋಗಿ ಎಂದು ಹೇಳಿ.",
                "AI Vision खोलो, डॉक्यूमेंट असिस्टेंट खोलो, सेटिंग्स खोलो, या पीछे जाओ जैसे कमांड बोलें।",
            ),
        )

    # Gemini structured NLU fallback for natural phrasing not caught by rules
    gemini_guess = classify_command_with_gemini(
        command=cleaned,
        language=language,
        allowed_intents=list(INTENT_REGISTRY.keys()),
        current_screen=current_screen,
    )
    if gemini_guess and gemini_guess["intent"] != "general_query":
        fallback_msg = gemini_guess.get("response_text") or _localize(
            language,
            f"Running {gemini_guess['intent'].replace('_', ' ')}.",
            "ಆಜ್ಞೆಯನ್ನು ಕಾರ್ಯಗತಗೊಳಿಸಲಾಗುತ್ತಿದೆ.",
            "कमांड चलाया जा रहा है।",
        )
        return _build_registered_response(
            intent=gemini_guess["intent"],
            response_text=fallback_msg,
            params=gemini_guess.get("params", {}),
            confidence=gemini_guess.get("confidence", 0.85),
            used_ai=True,
        )

    return _build_registered_response(
        "general_query",
        _localize(
            language,
            f'Command recognized: "{cleaned}". Say "help" for navigation or action commands.',
            f'ನೀವು "{cleaned}" ಎಂದು ಹೇಳಿದ್ದೀರಿ. ಆಜ್ಞೆಗಳಿಗಾಗಿ "ಸಹಾಯ" ಎಂದು ಹೇಳಿ.',
            f'आपने "{cleaned}" कहा। कमांड जानने के लिए "मदद" कहें।',
        ),
        confidence=0.4,
    )
