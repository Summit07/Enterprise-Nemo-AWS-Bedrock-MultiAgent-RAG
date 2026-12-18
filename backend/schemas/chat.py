"""Chat, approval, and health endpoint schemas."""
from typing import Any
from pydantic import BaseModel, Field


class ChatRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    thread_id: str | None = None


class ApprovalRequest(BaseModel):
    thread_id: str
    approved: bool


class ChatResponse(BaseModel):
    thread_id: str
    status: str
    answer: str | None = None
    approval: dict[str, Any] | None = None


class HealthResponse(BaseModel):
    ok: bool
    index: str
    semantic_memory_namespace: str
