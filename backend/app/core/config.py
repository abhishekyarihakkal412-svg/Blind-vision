"""Application configuration loaded from environment variables."""

from functools import lru_cache
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime settings for the VisionMate FastAPI backend."""

    app_name: str = "VisionMate API"
    app_env: str = "development"
    app_host: str = "0.0.0.0"
    app_port: int = 8000
    cors_origins: str = "http://localhost:8081,http://localhost:19006,http://127.0.0.1:8081"

    mongodb_uri: str = "mongodb://localhost:27017"
    mongodb_db_name: str = "visionmate"

    jwt_secret_key: str = "dev-only-change-before-production-visionmate-secret"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 1440

    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.1-flash-lite"
    google_maps_api_key: str = ""
    tesseract_cmd: str = "tesseract"
    max_upload_bytes: int = 10 * 1024 * 1024  # 10 MB
    max_vision_upload_bytes: int = 5 * 1024 * 1024  # 5 MB
    max_multipart_part_bytes: int = 10 * 1024 * 1024  # 10 MB for multipart form parts
    emergency_webhook_url: str = ""
    emergency_webhook_secret: str = ""
    twilio_account_sid: str = ""
    twilio_auth_token: str = ""
    twilio_from_number: str = ""
    twilio_messaging_service_sid: str = ""
    twilio_default_country_code: str = "+91"
    twilio_status_callback_url: str = ""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> List[str]:
        """Parse comma-separated CORS origins into a clean list."""
        origins = [o.strip() for o in self.cors_origins.split(",") if o.strip()]
        return origins or ["*"]


@lru_cache
def get_settings() -> Settings:
    """Return cached Settings instance."""
    return Settings()

