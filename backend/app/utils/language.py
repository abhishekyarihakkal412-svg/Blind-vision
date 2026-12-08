"""Language metadata and prompt instructions for English, Kannada, and Hindi."""

from typing import Dict, Literal

SupportedLanguage = Literal["en", "kn", "hi"]

LANGUAGE_NAMES: Dict[str, str] = {
    "en": "English",
    "kn": "Kannada",
    "hi": "Hindi",
}


def get_language_name(code: str) -> str:
    """Return human-readable language name defaulting to English."""
    return LANGUAGE_NAMES.get(code, "English")


def language_instruction(code: str) -> str:
    """Return an instruction guiding Gemini to respond in the user's chosen language."""
    name = get_language_name(code)
    return (
        f"Respond clearly and concisely in {name}, using plain, screen-reader-friendly "
        "sentences without markdown clutter."
    )

