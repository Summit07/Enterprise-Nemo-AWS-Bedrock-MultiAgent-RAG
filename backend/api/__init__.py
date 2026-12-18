"""API router aggregating all backend endpoints under /api."""
from fastapi import APIRouter
from backend.api.routes import cases, chat, health

api_router = APIRouter(prefix="/api")
api_router.include_router(health.router)
api_router.include_router(chat.router)
api_router.include_router(cases.router)

__all__ = ["api_router"]
