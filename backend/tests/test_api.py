"""Automated FastAPI endpoint tests using httpx ASGITransport and InMemoryDatabase."""

import base64

import httpx
import pytest

from app.core.database import set_database_override
from app.core.in_memory_db import InMemoryDatabase
from app.main import app
from app.services import gemini_service


@pytest.fixture(autouse=True)
def _disable_live_gemini_in_unit_tests(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(gemini_service, "is_gemini_configured", lambda: False)


@pytest.fixture()
async def client():
    fake_db = InMemoryDatabase()
    set_database_override(fake_db)  # type: ignore[arg-type]
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(
        transport=transport, base_url="http://testserver"
    ) as async_client:
        yield async_client
    set_database_override(None)


@pytest.mark.anyio
async def test_health_endpoint(client: httpx.AsyncClient):
    res = await client.get("/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ok"
    assert "mongodb_connected" in data


@pytest.mark.anyio
async def test_auth_preferences_conversations_and_tasks_flow(
    client: httpx.AsyncClient,
):
    reg_res = await client.post(
        "/api/auth/register",
        json={
            "full_name": "Asha Rao",
            "email": "asha@example.com",
            "password": "StrongPassword123",
            "preferred_language": "kn",
        },
    )
    assert reg_res.status_code == 201
    token = reg_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    dup_res = await client.post(
        "/api/auth/register",
        json={
            "full_name": "Asha Rao",
            "email": "asha@example.com",
            "password": "StrongPassword123",
            "preferred_language": "kn",
        },
    )
    assert dup_res.status_code == 409

    bad_login = await client.post(
        "/api/auth/login",
        json={"email": "asha@example.com", "password": "WrongPassword"},
    )
    assert bad_login.status_code == 401

    login_res = await client.post(
        "/api/auth/login",
        json={"email": "asha@example.com", "password": "StrongPassword123"},
    )
    assert login_res.status_code == 200
    assert login_res.json()["user"]["email"] == "asha@example.com"

    me_res = await client.get("/api/auth/me", headers=headers)
    assert me_res.status_code == 200
    assert me_res.json()["preferred_language"] == "kn"

    pref_get = await client.get("/api/preferences", headers=headers)
    assert pref_get.status_code == 200
    assert pref_get.json()["language"] == "kn"

    pref_put = await client.put(
        "/api/preferences",
        headers=headers,
        json={
            "theme_mode": "dark",
            "high_contrast": True,
            "font_scale": 1.4,
            "voice_feedback_enabled": True,
            "speech_rate": 1.25,
            "haptic_feedback_enabled": True,
            "reduce_motion": False,
            "language": "hi",
        },
    )
    assert pref_put.status_code == 200
    assert pref_put.json()["high_contrast"] is True
    assert pref_put.json()["font_scale"] == 1.4

    chat_res = await client.post(
        "/api/assistant/chat",
        headers=headers,
        json={"message": "Summarize my accessibility profile", "language": "hi"},
    )
    assert chat_res.status_code == 200
    conv_id = chat_res.json()["conversation_id"]

    conv_list = await client.get("/api/conversations", headers=headers)
    assert conv_list.status_code == 200
    assert len(conv_list.json()) == 1

    conv_del = await client.delete(f"/api/conversations/{conv_id}", headers=headers)
    assert conv_del.status_code == 204

    task_res = await client.post(
        "/api/work/tasks",
        headers=headers,
        json={"title": "Review quarterly accessibility audit", "priority": "high"},
    )
    assert task_res.status_code == 201
    task_id = task_res.json()["id"]

    tasks_list = await client.get("/api/work/tasks", headers=headers)
    assert tasks_list.status_code == 200
    assert len(tasks_list.json()) == 1

    patch_res = await client.patch(
        f"/api/work/tasks/{task_id}",
        headers=headers,
        json={"completed": True},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["completed"] is True

    del_res = await client.delete(f"/api/work/tasks/{task_id}", headers=headers)
    assert del_res.status_code == 204


@pytest.mark.anyio
async def test_assistant_vision_document_and_work_drafts(
    client: httpx.AsyncClient,
):
    cmd_res = await client.post(
        "/api/assistant/command",
        json={"command": "Open AI vision", "language": "en"},
    )
    assert cmd_res.status_code == 200
    assert cmd_res.json()["target_route"] == "/vision"

    sample_b64 = base64.b64encode(b"fake-image-bytes").decode("ascii")
    vision_res = await client.post(
        "/api/vision/analyze",
        data={
            "image_base64": sample_b64,
            "focus_mode": "general",
            "language": "en",
            "mime_type": "image/jpeg",
        },
    )
    assert vision_res.status_code == 200
    assert "uncertainty_note" in vision_res.json()

    upload_res = await client.post(
        "/api/document/upload",
        files={"file": ("notes.txt", b"Meeting deadline is Friday at 3 PM.", "text/plain")},
        data={"language": "en"},
    )
    assert upload_res.status_code == 201
    doc_id = upload_res.json()["document_id"]

    read_res = await client.post(
        "/api/document/read",
        json={"document_id": doc_id, "language": "en"},
    )
    assert read_res.status_code == 200
    assert "Friday" in read_res.json()["extracted_text"]

    ask_res = await client.post(
        "/api/document/ask",
        json={"document_id": doc_id, "question": "When is the deadline?", "language": "en"},
    )
    assert ask_res.status_code == 200
    assert "Friday" in ask_res.json()["answer"]

    doc_del = await client.delete(f"/api/document/{doc_id}")
    assert doc_del.status_code == 204

    resume_res = await client.post(
        "/api/work/resume",
        json={
            "full_name": "Ravi Kumar",
            "target_role": "QA Engineer",
            "skills": "Python, Accessibility, Testing",
            "language": "en",
        },
    )
    assert resume_res.status_code == 200
    assert "RAVI KUMAR" in resume_res.json()["formatted_text"]

    email_res = await client.post(
        "/api/work/email/draft",
        json={
            "recipient": "team@example.com",
            "subject": "Weekly Update",
            "purpose": "Sharing this week's accessibility test summary.",
            "tone": "formal",
            "language": "en",
        },
    )
    assert email_res.status_code == 200
    assert email_res.json()["requires_confirmation"] is True


def test_gemini_503_model_fallback(monkeypatch: pytest.MonkeyPatch):
    attempts = []

    class FakeModels:
        def generate_content(self, model, contents, config):
            attempts.append(model)
            if len(attempts) == 1:
                raise RuntimeError("503 UNAVAILABLE. High demand.")
            return type("Resp", (), {"text": "Fallback ok"})()

    class FakeClient:
        models = FakeModels()

    monkeypatch.setattr(gemini_service, "_get_client", lambda: FakeClient())
    res = gemini_service._generate_with_fallback("hi", None)
    assert res.text == "Fallback ok"
    assert len(attempts) == 2


@pytest.mark.anyio
async def test_multilingual_nlu_and_route_allowlist(client, monkeypatch: pytest.MonkeyPatch):
    # Natural-language vision phrasing -> /vision
    natural_vision = await client.post(
        "/api/assistant/command",
        json={"command": "I want to see what's in front of me", "language": "en"},
    )
    assert natural_vision.status_code == 200
    assert natural_vision.json()["intent"] == "vision_analyze"
    assert natural_vision.json()["target_route"] == "/vision"

    # Kannada command
    kn_res = await client.post(
        "/api/assistant/command",
        json={"command": "AI Vision ತೆರೆಯಿರಿ", "language": "kn"},
    )
    assert kn_res.status_code == 200
    assert kn_res.json()["target_route"] == "/vision"
    assert kn_res.json()["intent"] == "open_vision"

    # Hindi command
    hi_res = await client.post(
        "/api/assistant/command",
        json={"command": "दस्तावेज़ पढ़ें", "language": "hi"},
    )
    assert hi_res.status_code == 200
    assert hi_res.json()["intent"] == "document_read"
    assert hi_res.json()["target_route"] == "/document-reader"

    # Confirmation flags for sensitive commands
    del_res = await client.post(
        "/api/assistant/command",
        json={"command": "Delete document", "language": "en"},
    )
    assert del_res.status_code == 200
    assert del_res.json()["requires_confirmation"] is True

    # Ensure unregistered routes from Gemini NLU cannot bypass allowlist
    monkeypatch.setattr(
        "app.services.command_service.classify_command_with_gemini",
        lambda **kwargs: None,
    )
    unknown_res = await client.post(
        "/api/assistant/command",
        json={"command": "frobnicator xyz unknown", "language": "en"},
    )
    assert unknown_res.status_code == 200
    assert unknown_res.json()["intent"] == "general_query"
    assert unknown_res.json()["target_route"] is None


@pytest.mark.anyio
async def test_document_structured_pages_headings_tables_and_recent_list(client):
    sample_doc = (
        b"1. ACCOUNT SUMMARY\n\n"
        b"This is the opening paragraph with account status.\n\n"
        b"Item | Amount | Date\n"
        b"Internet | 799 | May 5\n"
        b"Power | 1200 | May 8\n"
    )
    up_res = await client.post(
        "/api/document/upload",
        files={"file": ("statement.txt", sample_doc, "text/plain")},
        data={"language": "en"},
    )
    assert up_res.status_code == 201
    doc_id = up_res.json()["document_id"]

    read_res = await client.post(
        "/api/document/read",
        json={"document_id": doc_id, "language": "en"},
    )
    assert read_res.status_code == 200
    data = read_res.json()
    assert data["page_count"] == 1
    assert len(data["pages"]) == 1
    assert "1. ACCOUNT SUMMARY" in data["headings"]
    assert len(data["tables"]) >= 1
    assert "Internet | 799 | May 5" in data["tables"][0]

    list_res = await client.get("/api/document")
    assert list_res.status_code == 200
    assert any(item["document_id"] == doc_id for item in list_res.json())

    # Voice NLU page jump and vision capture commands
    jump_res = await client.post(
        "/api/assistant/command",
        json={"command": "Go to page 3", "language": "en"},
    )
    assert jump_res.status_code == 200
    assert jump_res.json()["intent"] == "document_jump_page"
    assert jump_res.json()["params"]["pageNumber"] == 3

    cap_res = await client.post(
        "/api/assistant/command",
        json={"command": "Capture photo", "language": "en"},
    )
    assert cap_res.status_code == 200
    assert cap_res.json()["intent"] == "vision_capture"


@pytest.mark.anyio
async def test_document_read_and_ask_graceful_fallback_when_gemini_fails(
    client, monkeypatch: pytest.MonkeyPatch
):
    monkeypatch.setattr(gemini_service, "is_gemini_configured", lambda: True)

    def broken_gemini(*args, **kwargs):
        raise RuntimeError("503 UNAVAILABLE")

    monkeypatch.setattr(gemini_service, "_generate_with_fallback", broken_gemini)

    up_res = await client.post(
        "/api/document/upload",
        files={
            "file": (
                "bill.txt",
                b"Electricity Bill\nDue Date: May 20\nAmount Due: 1450 rupees",
                "text/plain",
            )
        },
        data={"language": "en"},
    )
    assert up_res.status_code == 201
    doc_id = up_res.json()["document_id"]

    read_res = await client.post(
        "/api/document/read",
        json={"document_id": doc_id, "language": "en"},
    )
    assert read_res.status_code == 200
    assert "Electricity Bill" in read_res.json()["extracted_text"]

    ask_res = await client.post(
        "/api/document/ask",
        json={"document_id": doc_id, "question": "What is the amount?", "language": "en"},
    )
    assert ask_res.status_code == 200
    assert "1450" in ask_res.json()["answer"]
