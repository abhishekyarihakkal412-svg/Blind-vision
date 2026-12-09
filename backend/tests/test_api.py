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


@pytest.mark.anyio
async def test_smart_navigation_endpoints_and_voice_commands(
    client, monkeypatch: pytest.MonkeyPatch
):
    from app.schemas.navigation import NavigationPlace
    from app.services import navigation_service

    async def fake_overpass(category, lat, lng, radius_meters):
        return [
            NavigationPlace(
                id="hosp-1",
                name="District Civil Hospital",
                category="hospital",
                address="MG Road, Hubballi",
                latitude=lat + 0.004,
                longitude=lng + 0.002,
                distance_meters=490,
            )
        ]

    monkeypatch.setattr(navigation_service, "_search_osm_overpass", fake_overpass)

    # Category search returns nearest hospitals
    search_res = await client.post(
        "/api/navigation/search",
        json={
            "query": "",
            "category": "hospital",
            "latitude": 15.3647,
            "longitude": 75.124,
            "language": "en",
        },
    )
    assert search_res.status_code == 200
    assert search_res.json()["provider"] == "osm-overpass"
    assert search_res.json()["places"][0]["name"] == "District Civil Hospital"

    # Ambiguous query triggers clarification prompt
    ambiguous_res = await client.post(
        "/api/navigation/search",
        json={
            "query": "nearby",
            "category": "all",
            "latitude": 15.3647,
            "longitude": 75.124,
            "language": "en",
        },
    )
    assert ambiguous_res.status_code == 200
    assert ambiguous_res.json()["needs_clarification"] is True
    assert "specific place" in ambiguous_res.json()["clarification_message"].lower()

    # Mock OSRM walking response
    class FakeOsrmResp:
        status_code = 200

        def json(self):
            return {
                "code": "Ok",
                "routes": [
                    {
                        "distance": 460,
                        "duration": 380,
                        "geometry": {
                            "coordinates": [
                                [75.124, 15.3647],
                                [75.125, 15.366],
                                [75.126, 15.3687],
                            ]
                        },
                        "legs": [
                            {
                                "steps": [
                                    {
                                        "distance": 210,
                                        "name": "Station Road",
                                        "maneuver": {
                                            "type": "depart",
                                            "modifier": "straight",
                                            "location": [75.124, 15.3647],
                                        },
                                        "geometry": {
                                            "coordinates": [
                                                [75.124, 15.3647],
                                                [75.125, 15.366],
                                            ]
                                        },
                                    },
                                    {
                                        "distance": 0,
                                        "name": "",
                                        "maneuver": {
                                            "type": "arrive",
                                            "location": [75.126, 15.3687],
                                        },
                                        "geometry": {
                                            "coordinates": [
                                                [75.126, 15.3687],
                                            ]
                                        },
                                    },
                                ]
                            }
                        ],
                    }
                ]
            }

    class FakeAsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def get(self, url, *args, **kwargs):
            if "nominatim" in url:
                raise RuntimeError("offline")
            return FakeOsrmResp()

    monkeypatch.setattr(navigation_service.httpx, "AsyncClient", FakeAsyncClient)

    route_res = await client.post(
        "/api/navigation/route",
        json={
            "origin_lat": 15.3647,
            "origin_lng": 75.124,
            "dest_lat": 15.3687,
            "dest_lng": 75.126,
            "dest_name": "District Civil Hospital",
            "language": "en",
        },
    )
    assert route_res.status_code == 200
    body = route_res.json()
    assert body["provider"] == "osrm-foot"
    assert len(body["steps"]) == 2
    assert "white cane" in body["safety_disclaimer"].lower()

    # Reverse geocode coordinate fallback
    rev_res = await client.post(
        "/api/navigation/reverse",
        json={"latitude": 15.3647, "longitude": 75.124, "language": "en"},
    )
    assert rev_res.status_code == 200
    assert rev_res.json()["provider"] == "coordinates-fallback"

    # Walking route outage -> 503
    async def broken_route(**kwargs):
        raise RuntimeError("network offline")

    monkeypatch.setattr("app.api.navigation.calculate_walking_route", broken_route)
    err_route = await client.post(
        "/api/navigation/route",
        json={
            "origin_lat": 15.3647,
            "origin_lng": 75.124,
            "dest_lat": 15.3687,
            "dest_lng": 75.126,
            "dest_name": "Hospital",
            "language": "en",
        },
    )
    assert err_route.status_code == 503

    # Multilingual navigation voice intent tests
    for phrase, lang, expected_intent, expected_confirm in [
        ("Take me to the nearest hospital", "en", "nav_find_place", False),
        ("Find nearby hospitals", "en", "nav_find_place", False),
        ("Find nearby bus stops", "en", "nav_find_place", False),
        ("Find nearby restaurants", "en", "nav_find_place", False),
        ("Find nearby pharmacies", "en", "nav_find_place", False),
        ("Find the nearest ATM", "en", "nav_find_place", False),
        ("Find nearby railway stations", "en", "nav_find_place", False),
        ("Tell me the nearest available place", "en", "nav_find_place", False),
        ("Repeat nearby places", "en", "nav_repeat_nearby", False),
        ("Find the nearest bus stop", "en", "nav_find_place", False),
        ("Navigate to my college", "en", "nav_find_place", False),
        ("Repeat the last direction", "en", "nav_repeat_instruction", False),
        ("Where am I now?", "en", "nav_where_am_i", False),
        ("How far is my destination?", "en", "nav_how_far", False),
        ("Stop navigation", "en", "nav_stop", True),
        ("ಹತ್ತಿರದ ಆಸ್ಪತ್ರೆಗೆ ಕರೆದೊಯ್ಯಿರಿ", "kn", "nav_find_place", False),
        ("नजदीकी अस्पताल ले चलो", "hi", "nav_find_place", False),
    ]:
        cmd_res = await client.post(
            "/api/assistant/command",
            json={"command": phrase, "language": lang},
        )
        assert cmd_res.status_code == 200
        cmd_json = cmd_res.json()
        assert cmd_json["intent"] == expected_intent
        assert cmd_json["target_route"] == "/navigation"
        assert cmd_json["requires_confirmation"] is expected_confirm


@pytest.mark.anyio
async def test_nearby_strict_radius_expansion_google_and_osm(
    client, monkeypatch: pytest.MonkeyPatch
):
    from app.schemas.navigation import NavigationPlace
    from app.services import navigation_service

    # 1. Google Places API (New) searchNearby uses locationRestriction & rejects > radius results
    captured_requests = []

    class FakeGoogleNewClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, headers=None, json=None, **kwargs):
            captured_requests.append((url, headers, json))

            class FakeResp:
                status_code = 200

                def json(self_inner):
                    radius = json["locationRestriction"]["circle"]["radius"]
                    lat = json["locationRestriction"]["circle"]["center"]["latitude"]
                    lng = json["locationRestriction"]["circle"]["center"]["longitude"]
                    if radius <= 500:
                        # Inject a rogue 4.8 km outlier + empty within 500m -> must reject 4.8km & expand!
                        return {
                            "places": [
                                {
                                    "id": "far-outlier",
                                    "displayName": {"text": "Distant Hospital 4.8km"},
                                    "formattedAddress": "Far Highway",
                                    "location": {"latitude": lat + 0.043, "longitude": lng},
                                }
                            ]
                        }
                    # Within 1000m returns two real nearby pharmacies (720m and 310m)
                    return {
                        "places": [
                            {
                                "id": "pharm-farther",
                                "displayName": {"text": "City Pharma 720m"},
                                "formattedAddress": "2nd Cross",
                                "location": {"latitude": lat + 0.0065, "longitude": lng},
                            },
                            {
                                "id": "pharm-closer",
                                "displayName": {"text": "Apollo Pharmacy 310m"},
                                "formattedAddress": "Main Road",
                                "location": {"latitude": lat + 0.0028, "longitude": lng},
                            },
                        ]
                    }

            return FakeResp()

    from app.core.config import get_settings

    monkeypatch.setattr(navigation_service, "_has_google_maps_key", lambda: True)
    monkeypatch.setattr(navigation_service.httpx, "AsyncClient", FakeGoogleNewClient)
    settings_obj = get_settings()
    monkeypatch.setattr(settings_obj, "google_maps_api_key", "test-google-key")

    gp_res = await client.post(
        "/api/navigation/search",
        json={
            "query": "",
            "category": "pharmacy",
            "latitude": 15.3647,
            "longitude": 75.124,
            "radius_meters": 500,
            "strict_nearby": True,
            "language": "en",
        },
    )
    assert gp_res.status_code == 200
    gp_json = gp_res.json()
    assert gp_json["provider"] == "google-places"
    # Started at 500m -> expanded to 1000m -> rejected 4.8km outlier & sorted closest first
    assert gp_json["search_radius_meters"] == 1000
    assert gp_json["expanded_radius"] is True
    assert len(captured_requests) == 2
    assert captured_requests[0][2]["locationRestriction"]["circle"]["radius"] == 500.0
    assert captured_requests[0][2]["rankPreference"] == "DISTANCE"
    assert captured_requests[1][2]["locationRestriction"]["circle"]["radius"] == 1000.0
    assert gp_json["places"][0]["name"] == "Apollo Pharmacy 310m"
    assert gp_json["places"][0]["distance_meters"] < gp_json["places"][1]["distance_meters"]

    # 2. If nothing is found up to 2km -> returns empty + clarification, NEVER 4-5km silent results
    monkeypatch.setattr(navigation_service, "_has_google_maps_key", lambda: False)
    seen_radii = []

    async def empty_overpass(category, lat, lng, radius_meters):
        seen_radii.append(radius_meters)
        return []

    async def empty_nominatim(query, category, lat, lng, radius_meters):
        return []

    monkeypatch.setattr(navigation_service, "_search_osm_overpass", empty_overpass)
    monkeypatch.setattr(navigation_service, "_search_osm_nominatim", empty_nominatim)

    none_res = await client.post(
        "/api/navigation/search",
        json={
            "query": "",
            "category": "atm",
            "latitude": 15.3647,
            "longitude": 75.124,
            "radius_meters": 500,
            "strict_nearby": True,
            "language": "en",
        },
    )
    assert none_res.status_code == 200
    assert seen_radii == [500, 1000, 2000]
    assert none_res.json()["places"] == []
    assert none_res.json()["search_radius_meters"] == 2000
    assert "no nearby atm" in none_res.json()["clarification_message"].lower()
