from .assistant import router as assistant_router
from .auth import router as auth_router
from .document import router as document_router
from .emergency import router as emergency_router
from .memory import router as memory_router
from .navigation import router as navigation_router
from .preferences import router as preferences_router
from .vision import router as vision_router
from .work import router as work_router

__all__ = [
    "auth_router",
    "assistant_router",
    "vision_router",
    "document_router",
    "emergency_router",
    "memory_router",
    "work_router",
    "preferences_router",
    "navigation_router",
]
