import base64
import io
from fastapi.testclient import TestClient
from PIL import Image

from app.main import app


def test_vision_accepts_large_base64_over_1024kib(monkeypatch):
    monkeypatch.setattr(
        "app.api.vision.analyze_image_with_gemini",
        lambda **_kwargs: ("Mocked scene description", None, "high", "None.", True),
    )
    img = Image.effect_noise((1200, 1200), 64.0).convert("RGB")
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=98)
    jpeg_bytes = buf.getvalue()
    assert len(jpeg_bytes) > 900_000
    b64 = base64.b64encode(jpeg_bytes).decode("ascii")
    assert len(b64) > 1024 * 1024

    with TestClient(app) as client:
        res = client.post(
            "/api/vision/analyze",
            data={
                "image_base64": b64,
                "focus_mode": "general",
                "language": "en",
                "mime_type": "image/jpeg",
            },
        )
        assert res.status_code == 200, res.text


def test_vision_rejects_oversized_image_over_5mb():
    oversized = b"x" * (5 * 1024 * 1024 + 100)
    with TestClient(app) as client:
        res = client.post(
            "/api/vision/analyze",
            files={"image": ("big.jpg", oversized, "image/jpeg")},
            data={"focus_mode": "general", "language": "en"},
        )
        assert res.status_code == 413
        assert "5.0 MB" in res.json()["detail"]


def test_vision_rejects_unsupported_mime_and_invalid_bytes():
    with TestClient(app) as client:
        res_mime = client.post(
            "/api/vision/analyze",
            files={"image": ("notes.txt", b"hello", "text/plain")},
            data={"focus_mode": "general", "language": "en"},
        )
        assert res_mime.status_code == 415
