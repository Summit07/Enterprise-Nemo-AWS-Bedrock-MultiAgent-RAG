"""Health check endpoint."""
from fastapi import APIRouter, Request
from backend.core.config import settings
from backend.schemas.chat import HealthResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
def health(request: Request):
    workflow = getattr(request.app.state, "workflow", None)
    return {
        "ok": workflow is not None,
        "index": settings.pinecone_index,
        "semantic_memory_namespace": "customer-memory",
    }
