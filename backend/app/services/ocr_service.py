"""Document text, page, heading, paragraph, and table extraction via pypdf, Tesseract OCR, and Gemini fallback."""

import io
import re
import shutil
from typing import Dict, List, Literal, Optional, Tuple

from PIL import Image, ImageOps
from pypdf import PdfReader
import pytesseract

from app.core.config import get_settings
from app.schemas.document import DocumentPageItem
from app.services.gemini_service import extract_document_with_gemini

ExtractionMethod = Literal["pdf-text", "tesseract-ocr", "gemini-ocr", "plain-text"]


def is_tesseract_available() -> bool:
    """Check whether the Tesseract OCR executable is available on the host."""
    cmd = get_settings().tesseract_cmd
    return shutil.which(cmd) is not None


def _resolve_tesseract_lang(language: str) -> str:
    """Select regional OCR traineddata ('kan'/'hin' + 'eng') when available."""
    preferred_map = {
        "kn": ["kan+eng", "kan", "eng"],
        "hi": ["hin+eng", "hin", "eng"],
        "en": ["eng"],
    }
    candidates = preferred_map.get(language, ["eng"])
    try:
        installed = set(pytesseract.get_languages(config=""))
    except Exception:
        return "eng"

    for candidate in candidates:
        parts = candidate.split("+")
        if all(part in installed for part in parts):
            return candidate
    return "eng"


def _preprocess_image_for_ocr(image_bytes: bytes) -> Image.Image:
    """Fix EXIF orientation and convert image to high-contrast grayscale for OCR."""
    image = Image.open(io.BytesIO(image_bytes))
    image = ImageOps.exif_transpose(image)
    gray = ImageOps.grayscale(image)
    return ImageOps.autocontrast(gray)


def _split_paragraphs(text: str) -> List[str]:
    normalized = text.replace("\r\n", "\n").strip()
    if not normalized:
        return []
    blocks = re.split(r"\n\s*\n+", normalized)
    paragraphs = [
        " ".join(line.strip() for line in block.splitlines() if line.strip())
        for block in blocks
        if block.strip()
    ]
    if len(paragraphs) <= 1:
        lines = [line.strip() for line in normalized.splitlines() if line.strip()]
        if len(lines) > 1:
            return lines
    return paragraphs


def _extract_headings(text: str) -> List[str]:
    headings: List[str] = []
    seen = set()
    for raw_line in text.replace("\r\n", "\n").splitlines():
        line = raw_line.strip()
        if not line or len(line) > 85 or line.startswith("[Page "):
            continue
        is_md = line.startswith("#")
        is_numbered = bool(re.match(r"^(?:\d+(?:\.\d+)*[.)]\s+|[A-Z]\.\s+)[A-Za-z0-9]", line))
        is_all_caps = (
            len(line) >= 4
            and line == line.upper()
            and any(c.isalpha() for c in line)
            and "|" not in line
        )
        is_short_colon = line.endswith(":") and len(line) <= 60 and not line.lower().startswith("http")
        if is_md or is_numbered or is_all_caps or is_short_colon:
            cleaned = line.lstrip("#").rstrip(":").strip()
            if cleaned and cleaned not in seen:
                seen.add(cleaned)
                headings.append(cleaned)
    return headings[:25]


def _extract_tables(text: str) -> List[str]:
    """
    Detect multi-column tabular rows (pipes, tabs, or >=3-space column gaps)
    and format them into screen-reader-friendly row descriptions.
    """
    tables: List[str] = []
    current_rows: List[str] = []

    def flush_table() -> None:
        if len(current_rows) >= 2:
            tables.append("\n".join(current_rows))
        current_rows.clear()

    for raw_line in text.replace("\r\n", "\n").splitlines():
        line = raw_line.strip()
        if not line:
            flush_table()
            continue

        cells: List[str] = []
        if "|" in line and line.count("|") >= 1:
            cells = [c.strip() for c in line.strip("|").split("|") if c.strip()]
        elif "\t" in line:
            cells = [c.strip() for c in line.split("\t") if c.strip()]
        elif re.search(r"\s{3,}", line):
            cells = [c.strip() for c in re.split(r"\s{3,}", line) if c.strip()]

        if len(cells) >= 2:
            current_rows.append(" | ".join(cells))
        else:
            flush_table()

    flush_table()
    return tables[:10]


def _build_page_item(page_number: int, text: str) -> DocumentPageItem:
    return DocumentPageItem(
        page_number=page_number,
        text=text.strip(),
        headings=_extract_headings(text),
        paragraphs=_split_paragraphs(text),
        tables=_extract_tables(text),
    )


def _split_text_into_pages(raw_text: str) -> List[DocumentPageItem]:
    """Parse [Page N] markers into structured DocumentPageItem objects."""
    matches = list(re.finditer(r"\[Page\s+(\d+)\]\s*\n?", raw_text, flags=re.IGNORECASE))
    if not matches:
        return [_build_page_item(1, raw_text)]

    pages: List[DocumentPageItem] = []
    for idx, match in enumerate(matches):
        page_num = int(match.group(1))
        start = match.end()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(raw_text)
        body = raw_text[start:end].strip()
        if body:
            pages.append(_build_page_item(page_num, body))
    return pages or [_build_page_item(1, raw_text)]


def extract_structured_document(
    file_bytes: bytes,
    file_name: str,
    mime_type: str,
    language: str = "en",
) -> Dict[str, object]:
    """
    Extract readable text plus page-by-page breakdown, headings, paragraphs, and tables.
    Supports embedded PDF text, embedded scanned PDF images via Tesseract/Gemini,
    image OCR with EXIF rotation + regional language support, and plain-text files.
    """
    lower_name = file_name.lower()
    lower_mime = mime_type.lower()

    if "pdf" in lower_mime or lower_name.endswith(".pdf"):
        pages: List[DocumentPageItem] = []
        method: ExtractionMethod = "pdf-text"

        settings = get_settings()
        pytesseract.pytesseract.tesseract_cmd = settings.tesseract_cmd
        has_tesseract = is_tesseract_available()
        ocr_lang = _resolve_tesseract_lang(language) if has_tesseract else "eng"

        try:
            reader = PdfReader(io.BytesIO(file_bytes))
            if reader.is_encrypted:
                try:
                    reader.decrypt("")
                except Exception:
                    reader = None
        except Exception:
            reader = None

        if reader is not None:
            for idx, page in enumerate(reader.pages, start=1):
                try:
                    extracted = (page.extract_text() or "").strip()
                except Exception:
                    extracted = ""

                # Attempt embedded image OCR for scanned PDF pages lacking text layers
                if not extracted and has_tesseract:
                    image_texts: List[str] = []
                    try:
                        for img in page.images:
                            img_obj = _preprocess_image_for_ocr(img.data)
                            ocr_chunk = pytesseract.image_to_string(
                                img_obj, lang=ocr_lang, config="--psm 6"
                            ).strip()
                            if ocr_chunk:
                                image_texts.append(ocr_chunk)
                    except Exception:
                        image_texts = []
                    if image_texts:
                        extracted = "\n".join(image_texts)
                        method = "tesseract-ocr"

                if extracted:
                    pages.append(_build_page_item(idx, extracted))

        if not pages:
            gemini_extracted = extract_document_with_gemini(
                file_bytes=file_bytes,
                mime_type="application/pdf",
                language=language,
            )
            if gemini_extracted:
                pages = _split_text_into_pages(gemini_extracted)
                method = "gemini-ocr"

        if not pages:
            empty_msg = (
                "No readable text could be extracted from this PDF. "
                "It may be password-protected, scanned without OCR, or temporarily unreachable by Gemini AI."
            )
            pages = [_build_page_item(1, empty_msg)]

        combined = "\n\n".join(f"[Page {p.page_number}]\n{p.text}" for p in pages).strip()
        all_headings = [h for p in pages for h in p.headings]
        all_tables = [t for p in pages for t in p.tables]
        return {
            "method": method,
            "extracted_text": combined,
            "page_count": len(pages),
            "pages": pages,
            "headings": all_headings[:25],
            "tables": all_tables[:10],
        }

    if lower_mime.startswith("text/") or lower_name.endswith(
        (".txt", ".md", ".csv", ".log")
    ):
        text = file_bytes.decode("utf-8", errors="replace").strip()
        content = text or "The uploaded text file is empty."
        page = _build_page_item(1, content)
        return {
            "method": "plain-text",
            "extracted_text": content,
            "page_count": 1,
            "pages": [page],
            "headings": page.headings,
            "tables": page.tables,
        }

    # Image OCR via Tesseract (preprocessed + regional language) with Gemini OCR fallback
    settings = get_settings()
    pytesseract.pytesseract.tesseract_cmd = settings.tesseract_cmd
    extracted = ""
    method = "tesseract-ocr"

    if is_tesseract_available():
        try:
            processed = _preprocess_image_for_ocr(file_bytes)
            ocr_lang = _resolve_tesseract_lang(language)
            extracted = pytesseract.image_to_string(
                processed, lang=ocr_lang, config="--psm 6"
            ).strip()
        except Exception:
            extracted = ""

    if not extracted:
        gemini_img_text = extract_document_with_gemini(
            file_bytes=file_bytes,
            mime_type=mime_type if mime_type.startswith("image/") else "image/jpeg",
            language=language,
        )
        if gemini_img_text:
            extracted = gemini_img_text
            method = "gemini-ocr"
        elif not is_tesseract_available():
            raise RuntimeError(
                "Tesseract OCR executable was not found on the server and Gemini OCR could not read this image. "
                "Install Tesseract OCR or verify GEMINI_API_KEY in backend/.env."
            )

    if not extracted:
        extracted = "No clear printed text could be extracted from this image."

    page = _build_page_item(1, extracted)
    return {
        "method": method,
        "extracted_text": extracted,
        "page_count": 1,
        "pages": [page],
        "headings": page.headings,
        "tables": page.tables,
    }


def extract_text_from_document(
    file_bytes: bytes,
    file_name: str,
    mime_type: str,
    language: str = "en",
) -> Tuple[ExtractionMethod, str]:
    """Compatibility wrapper returning (extraction_method, combined_text)."""
    result = extract_structured_document(
        file_bytes=file_bytes,
        file_name=file_name,
        mime_type=mime_type,
        language=language,
    )
    return (result["method"], str(result["extracted_text"]))
