"""VisionMate FastAPI application entrypoint."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import (
    assistant_router,
    auth_router,
    document_router,
    emergency_router,
    memory_router,
    navigation_router,
    preferences_router,
    vision_router,
    work_router,
)
from app.core.config import get_settings
from app.core.database import (
    close_mongo_connection,
    connect_to_mongo,
    get_last_db_diagnostics,
    get_last_db_error,
    is_mongo_connected,
)
from app.services.gemini_service import is_gemini_configured
from app.services.ocr_service import is_tesseract_available


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Connect and disconnect MongoDB cleanly with application lifespan."""
    await connect_to_mongo()
    yield
    await close_mongo_connection()


def create_app() -> FastAPI:
    """Create and configure the VisionMate FastAPI application."""
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        description=(
            "Backend REST API for VisionMate – AI-Powered Digital Independence Assistant."
        ),
        version="1.0.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(auth_router)
    app.include_router(assistant_router)
    app.include_router(vision_router)
    app.include_router(document_router)
    app.include_router(work_router)
    app.include_router(preferences_router)
    app.include_router(navigation_router)
    app.include_router(emergency_router)
    app.include_router(memory_router)

    @app.get("/health", tags=["Health"])
    async def health_check() -> dict:
        payload = {
            "status": "ok",
            "service": settings.app_name,
            "mongodb_connected": is_mongo_connected(),
            "gemini_configured": is_gemini_configured(),
            "tesseract_available": is_tesseract_available(),
        }
        db_err = get_last_db_error()
        db_diag = get_last_db_diagnostics()
        if not is_mongo_connected() and db_err:
            payload["database_error"] = db_err
        if not is_mongo_connected() and db_diag:
            payload["database_diagnostics"] = db_diag
        return payload

    return app


app = create_app()

