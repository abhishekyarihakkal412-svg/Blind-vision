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
    assert seen_radii == [500, 1000, 2000, 10000, 50000]
    assert none_res.json()["places"] == []
    assert none_res.json()["search_radius_meters"] == 50000
    assert "within 50 kilometres" in none_res.json()["clarification_message"].lower()


@pytest.mark.anyio
async def test_speech_rate_2x_disclaimer_and_emergency_sos_flow(
    client: httpx.AsyncClient,
):
    reg_res = await client.post(
        "/api/auth/register",
        json={
            "full_name": "Kiran Shetty",
            "email": "kiran@example.com",
            "password": "StrongPassword123",
            "preferred_language": "en",
        },
    )
    assert reg_res.status_code == 201
    token = reg_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Default speech_rate is 1.25; updating to 2x & 1.75x succeeds
    pref_default = await client.get("/api/preferences", headers=headers)
    assert pref_default.status_code == 200
    assert pref_default.json()["speech_rate"] == 1.25

    pref_2x = await client.put(
        "/api/preferences",
        headers=headers,
        json={
            "theme_mode": "dark",
            "high_contrast": False,
            "font_scale": 1,
            "voice_feedback_enabled": True,
            "speech_rate": 2,
            "haptic_feedback_enabled": True,
            "reduce_motion": False,
            "language": "en",
        },
    )
    assert pref_2x.status_code == 200
    assert pref_2x.json()["speech_rate"] == 2

    # Navigation route includes required Assistive Navigation Disclaimer wording
    from app.services import navigation_service

    route_res = await client.post(
        "/api/navigation/route",
        json={
            "origin_lat": 15.3647,
            "origin_lng": 75.124,
            "dest_lat": 15.368,
            "dest_lng": 75.126,
            "dest_name": "City Hospital",
            "language": "en",
        },
    )
    # Even if offline or OSM fallback responds or raises 503, verify direct notice helper text
    safety, _ = navigation_service.get_navigation_safety_notices("en")
    assert "curbs, stairs, holes, or moving vehicles" in safety
    assert "safe to cross" in safety
    assert "Orientation and Mobility" in safety
    assert route_res.status_code in (200, 503)

    # Voice command classification for calling, SOS, and 2x speech rate
    cmd_call = await client.post(
        "/api/assistant/command",
        headers=headers,
        json={"command": "Call Abhishek", "language": "en"},
    )
    assert cmd_call.status_code == 200
    assert cmd_call.json()["intent"] == "call_contact"
    assert cmd_call.json()["params"]["contactQuery"] == "Abhishek"

    cmd_sos = await client.post(
        "/api/assistant/command",
        headers=headers,
        json={"command": "Send my location to my family", "language": "en"},
    )
    assert cmd_sos.status_code == 200
    assert cmd_sos.json()["intent"] == "emergency_sos"
    assert cmd_sos.json()["requires_confirmation"] is True

    cmd_rate = await client.post(
        "/api/assistant/command",
        headers=headers,
        json={"command": "Set speech rate to 2x", "language": "en"},
    )
    assert cmd_rate.status_code == 200
    assert cmd_rate.json()["intent"] == "change_speech_rate"
    assert cmd_rate.json()["params"]["speechRate"] == 2

    # Emergency contacts, consent, test alert, start SOS, location update, and stop
    contact_res = await client.post(
        "/api/emergency/contacts",
        headers=headers,
        json={
            "name": "Ramesh Shetty",
            "phone": "+919876543210",
            "relationship": "Father",
            "source": "manual",
        },
    )
    assert contact_res.status_code == 201
    contact_id = contact_res.json()["id"]

    # Starting SOS without explicit consent must be rejected (400)
    denied_sos = await client.post(
        "/api/emergency/sos/start",
        headers=headers,
        json={
            "latitude": 15.3647,
            "longitude": 75.124,
            "duration_minutes": 30,
            "consent_confirmed": False,
        },
    )
    assert denied_sos.status_code == 400

    # Enable consent in preferences
    epref_res = await client.put(
        "/api/emergency/preferences",
        headers=headers,
        json={
            "location_sharing_consent": True,
            "share_duration_minutes": 30,
            "require_voice_confirmation": True,
            "allow_direct_sos_button": False,
            "custom_message": "Please call me immediately.",
        },
    )
    assert epref_res.status_code == 200
    assert epref_res.json()["location_sharing_consent"] is True

    # Safe test alert passes without creating an active SOS session
    test_res = await client.post("/api/emergency/sos/test", headers=headers)
    assert test_res.status_code == 200
    assert test_res.json()["ready"] is True
    assert test_res.json()["contacts_count"] == 1

    # Start authenticated SOS live location session
    start_res = await client.post(
        "/api/emergency/sos/start",
        headers=headers,
        json={
            "latitude": 15.3647,
            "longitude": 75.124,
            "accuracy_meters": 12.0,
            "duration_minutes": 30,
            "consent_confirmed": True,
        },
    )
    assert start_res.status_code == 201
    sos_data = start_res.json()
    session_id = sos_data["session_id"]
    assert sos_data["is_active"] is True
    assert "https://www.google.com/maps?q=15.364700,75.124000" == sos_data["map_url"]
    assert len(sos_data["notified_contacts"]) == 1

    # Update live GPS location
    loc_res = await client.post(
        f"/api/emergency/sos/{session_id}/location",
        headers=headers,
        json={"latitude": 15.3652, "longitude": 75.1245, "accuracy_meters": 9.0},
    )
    assert loc_res.status_code == 200
    assert "15.365200,75.124500" in loc_res.json()["map_url"]

    # Active session visible only to owner
    active_res = await client.get("/api/emergency/sos/active", headers=headers)
    assert active_res.status_code == 200
    assert active_res.json()["session_id"] == session_id

    # Stop sharing clears temporary coordinates & deactivates session
    stop_res = await client.post(f"/api/emergency/sos/{session_id}/stop", headers=headers)
    assert stop_res.status_code == 200
    assert stop_res.json()["is_active"] is False
    assert stop_res.json()["map_url"] == ""

    # Verify event_id idempotency & location_available=False handling
    no_gps_1 = await client.post(
        "/api/emergency/sos/start",
        headers=headers,
        json={
            "latitude": None,
            "longitude": None,
            "location_available": False,
            "duration_minutes": 15,
            "consent_confirmed": True,
            "event_id": "evt_backend_dedup_001",
        },
    )
    assert no_gps_1.status_code == 201
    no_gps_data = no_gps_1.json()
    assert no_gps_data["event_id"] == "evt_backend_dedup_001"
    assert no_gps_data["latitude"] is None
    assert no_gps_data["longitude"] is None
    assert no_gps_data["map_url"] == ""
    assert "Current GPS location is unavailable." in no_gps_data["alert_message"]

    # Duplicate event_id returns same session_id without creating a duplicate session
    no_gps_2 = await client.post(
        "/api/emergency/sos/start",
        headers=headers,
        json={
            "latitude": None,
            "longitude": None,
            "location_available": False,
            "duration_minutes": 15,
            "consent_confirmed": True,
            "event_id": "evt_backend_dedup_001",
        },
    )
    assert no_gps_2.status_code == 201
    assert no_gps_2.json()["session_id"] == no_gps_data["session_id"]
    await client.post(f"/api/emergency/sos/{no_gps_data['session_id']}/stop", headers=headers)

    del_res = await client.delete(f"/api/emergency/contacts/{contact_id}", headers=headers)
    assert del_res.status_code == 204


@pytest.mark.anyio
async def test_smart_memory_end_to_end_and_isolation(client):
    from datetime import datetime, timedelta, timezone
    from app.core.database import get_database
    from app.models.collections import MEMORIES_COLLECTION

    # Register primary user
    reg1 = await client.post(
        "/api/auth/register",
        json={
            "full_name": "Memory Owner",
            "email": "memory_owner@example.com",
            "password": "Password123!",
            "preferred_language": "en",
        },
    )
    assert reg1.status_code == 201
    token1 = reg1.json()["access_token"]
    headers1 = {"Authorization": f"Bearer {token1}"}

    # Register second user to verify strict user isolation
    reg2 = await client.post(
        "/api/auth/register",
        json={
            "full_name": "Other User",
            "email": "other_user@example.com",
            "password": "Password123!",
            "preferred_language": "en",
        },
    )
    assert reg2.status_code == 201
    headers2 = {"Authorization": f"Bearer {reg2.json()['access_token']}"}

    # TEST 1: Extract & save Rahul's phone number, then recall it
    ext_res = await client.post(
        "/api/memory/extract",
        headers=headers1,
        json={"utterance": "Remember Rahul's phone number is 9876543210.", "language": "en"},
    )
    assert ext_res.status_code == 200
    draft = ext_res.json()
    assert draft["category"] == "Contacts and Phone Numbers"

    create1 = await client.post(
        "/api/memory/create",
        headers=headers1,
        json={
            "title": draft["title"],
            "content": draft["content"],
            "category": draft["category"],
            "keywords": draft["keywords"],
            "is_important": False,
        },
    )
    assert create1.status_code == 201
    rahul_id = create1.json()["memory_id"]

    q1 = await client.post(
        "/api/memory/search",
        headers=headers1,
        json={"query": "What is Rahul's phone number?", "language": "en"},
    )
    assert q1.status_code == 200
    assert "9876543210" in q1.json()["answer_text"]

    # Isolation: user 2 cannot read or search user 1's memory
    iso_get = await client.get(f"/api/memory/{rahul_id}", headers=headers2)
    assert iso_get.status_code == 404
    iso_search = await client.post(
        "/api/memory/search",
        headers=headers2,
        json={"query": "What is Rahul's phone number?", "language": "en"},
    )
    assert iso_search.status_code == 200
    assert iso_search.json()["matches"] == []

    # TEST 2: Address saved yesterday
    addr_res = await client.post(
        "/api/memory/create",
        headers=headers1,
        json={
            "title": "College Address",
            "content": "BVB Engineering College, Vidyanagar, Hubballi",
            "category": "Addresses and Locations",
            "keywords": ["college", "address", "hubballi"],
            "is_important": True,
        },
    )
    assert addr_res.status_code == 201
    addr_id = addr_res.json()["memory_id"]
    yesterday_iso = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
    db = get_database()
    await db[MEMORIES_COLLECTION].update_one(
        {"memory_id": addr_id},
        {"$set": {"created_at": yesterday_iso, "updated_at": yesterday_iso}},
    )

    q2 = await client.post(
        "/api/memory/search",
        headers=headers1,
        json={"query": "What address did I save yesterday?", "language": "en"},
    )
    assert q2.status_code == 200
    assert "Vidyanagar" in q2.json()["answer_text"]

    # TEST 3: Assignment deadline
    await client.post(
        "/api/memory/create",
        headers=headers1,
        json={
            "title": "Assignment Deadline",
            "content": "My assignment is due on Friday at 5 PM.",
            "category": "Education and Study Notes",
            "keywords": ["assignment", "deadline", "friday"],
            "is_important": True,
        },
    )
    q3 = await client.post(
        "/api/memory/search",
        headers=headers1,
        json={"query": "What was the assignment deadline I told you?", "language": "en"},
    )
    assert q3.status_code == 200
    assert "Friday" in q3.json()["answer_text"]

    # TEST 4: Missing information
    q4 = await client.post(
        "/api/memory/search",
        headers=headers1,
        json={"query": "What is my passport PIN?", "language": "en"},
    )
    assert q4.status_code == 200
    assert q4.json()["matches"] == []
    assert "couldn't find" in q4.json()["answer_text"].lower()

    # TEST 5: Similar notes trigger clarification
    await client.post(
        "/api/memory/create",
        headers=headers1,
        json={
            "title": "Doctor Appointment Alpha",
            "content": "City Clinic visit on Tuesday morning.",
            "category": "Tasks and Reminders",
            "keywords": ["doctor", "clinic", "visit"],
        },
    )
    await client.post(
        "/api/memory/create",
        headers=headers1,
        json={
            "title": "Doctor Appointment Beta",
            "content": "Dental Clinic visit on Wednesday evening.",
            "category": "Tasks and Reminders",
            "keywords": ["doctor", "clinic", "visit"],
        },
    )
    q5 = await client.post(
        "/api/memory/search",
        headers=headers1,
        json={"query": "doctor clinic visit", "language": "en"},
    )
    assert q5.status_code == 200
    assert q5.json()["multiple_matches"] is True
    assert len(q5.json()["matches"]) >= 2

    # TEST 6: Update Rahul's phone number
    upd_res = await client.put(
        f"/api/memory/{rahul_id}",
        headers=headers1,
        json={"content": "Rahul's new phone number is 9123456789"},
    )
    assert upd_res.status_code == 200
    assert "9123456789" in upd_res.json()["content"]

    # Conflict-safe sync: stale local update must NOT overwrite newer server record
    stale_time = (datetime.now(timezone.utc) - timedelta(days=2)).isoformat()
    sync_res = await client.post(
        "/api/memory/sync",
        headers=headers1,
        json={
            "memories": [
                {
                    "memory_id": rahul_id,
                    "title": "Stale Title",
                    "content": "0000000000",
                    "category": "Contacts and Phone Numbers",
                    "keywords": ["rahul"],
                    "updated_at": stale_time,
                }
            ]
        },
    )
    assert sync_res.status_code == 200
    assert sync_res.json()["skipped_older_count"] >= 1
    check_rahul = await client.get(f"/api/memory/{rahul_id}", headers=headers1)
    assert "9123456789" in check_rahul.json()["content"]

    # Delete single & delete-by-filter
    del_rahul = await client.delete(f"/api/memory/{rahul_id}", headers=headers1)
    assert del_rahul.status_code == 204

    bulk_del = await client.post(
        "/api/memory/delete-by-filter",
        headers=headers1,
        json={"date_filter": "yesterday"},
    )
    assert bulk_del.status_code == 200
    assert bulk_del.json()["deleted_count"] >= 1


@pytest.mark.anyio
async def test_smart_navigation_50km_strict_radius_and_exclusion(
    client, monkeypatch: pytest.MonkeyPatch
):
    from app.schemas.navigation import NavigationPlace
    from app.services import navigation_service

    async def fake_overpass(category, lat, lng, radius_meters):
        # Return 1 place at ~2.2 km, 1 at ~33 km, and 1 out-of-bounds place at ~66 km
        return [
            NavigationPlace(
                id="far-invalid",
                name="Distant Hospital 66km",
                category="hospital",
                address="Far City",
                latitude=lat + 0.60,  # ~66.7 km north
                longitude=lng,
                distance_meters=66700,
            ),
            NavigationPlace(
                id="mid-valid",
                name="Regional Hospital 33km",
                category="hospital",
                address="Highway Road",
                latitude=lat + 0.30,  # ~33.3 km north
                longitude=lng,
                distance_meters=33300,
            ),
            NavigationPlace(
                id="near-valid",
                name="City Hospital 2km",
                category="hospital",
                address="Main Road",
                latitude=lat + 0.02,  # ~2.2 km north
                longitude=lng,
                distance_meters=2200,
            ),
        ]

    monkeypatch.setattr(navigation_service, "_search_osm_overpass", fake_overpass)

    res = await client.post(
        "/api/navigation/search",
        json={
            "query": "",
            "category": "hospital",
            "latitude": 15.3647,
            "longitude": 75.124,
            "radius_meters": 50000,
            "language": "en",
        },
    )
    assert res.status_code == 200
    places = res.json()["places"]
    names = [p["name"] for p in places]
    assert "Distant Hospital 66km" not in names
    assert names == ["City Hospital 2km", "Regional Hospital 33km"]
    assert all(p["distance_meters"] <= 50000 for p in places)

    # When nothing is found within 50 km, return exact empty-results message
    async def fake_empty(*args, **kwargs):
        return []

    monkeypatch.setattr(navigation_service, "_search_osm_overpass", fake_empty)
    monkeypatch.setattr(navigation_service, "_search_osm_nominatim", fake_empty)

    empty_res = await client.post(
        "/api/navigation/search",
        json={
            "query": "",
            "category": "police_station",
            "latitude": 15.3647,
            "longitude": 75.124,
            "radius_meters": 500,
            "language": "en",
        },
    )
    assert empty_res.status_code == 200
    assert empty_res.json()["places"] == []
    assert (
        empty_res.json()["clarification_message"]
        == "I couldn't find any matching places within 50 kilometres of your current location."
    )


@pytest.mark.anyio
async def test_production_mode_refuses_local_db_fallback_and_returns_503():
    from app.core import database as db_mod
    from app.core.config import get_settings

    settings = get_settings()
    orig_env = settings.app_env
    orig_uri = settings.mongodb_uri
    try:
        db_mod.set_database_override(None)
        settings.app_env = "production"
        settings.mongodb_uri = "mongodb://127.0.0.1:27999"
        await db_mod.connect_to_mongo()
        assert db_mod.is_mongo_connected() is False
        assert db_mod.get_last_db_error() is not None

        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(
            transport=transport, base_url="http://testserver"
        ) as raw_client:
            h_res = await raw_client.get("/health")
            assert h_res.status_code == 200
            assert h_res.json()["mongodb_connected"] is False
            assert "database_error" in h_res.json()

            reg_res = await raw_client.post(
                "/api/auth/register",
                json={
                    "full_name": "Prod Fail Test",
                    "email": "prodfail@example.com",
                    "password": "Password123!",
                    "preferred_language": "en",
                },
            )
            assert reg_res.status_code == 503
    finally:
        settings.app_env = orig_env
        settings.mongodb_uri = orig_uri
        db_mod.set_database_override(None)

