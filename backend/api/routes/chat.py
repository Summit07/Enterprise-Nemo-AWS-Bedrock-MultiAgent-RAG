"""Chat and human-in-the-loop approval endpoints."""
import logging
import uuid
import rius
from fastapi import APIRouter, HTTPException, Request
from langgraph.types import Command
from backend.db.postgres import event, message, save_fact
from backend.schemas.chat import ApprovalRequest, ChatRequest
from backend.services.facts import extract_facts
from backend.services.guardrails import validate
from backend.services.memory import upsert_fact

router = APIRouter(tags=["chat"])
logger = logging.getLogger(__name__)


def _workflow_view(workflow, thread_id: str) -> dict:
    state = workflow.get_state({"configurable": {"thread_id": thread_id}})
    if state.interrupts:
        return {
            "thread_id": thread_id,
            "status": "approval_required",
            "approval": state.interrupts[0].value,
        }
    return {
        "thread_id": thread_id,
        "status": "completed",
        "answer": state.values.get("answer", "No response available."),
    }


def _get_workflow(request: Request):
    workflow = getattr(request.app.state, "workflow", None)
    if workflow is None:
        raise HTTPException(status_code=503, detail="Workflow is not initialized.")
    return workflow


@router.post("/chat")
@rius.observe
def chat(req: ChatRequest, request: Request):
    workflow = _get_workflow(request)
    thread = req.thread_id or str(uuid.uuid4())
    if req.thread_id:
        old = workflow.get_state({"configurable": {"thread_id": thread}})
        if old.interrupts:
            raise HTTPException(
                status_code=409,
                detail="Resolve pending human approval before sending another message.",
            )
    try:
        validate(req.question)
    except ValueError as e:
        event(thread, "guardrail_blocked", {"reason": str(e)})
        return {
            "thread_id": thread,
            "status": "completed",
            "answer": "I cannot help with that request.",
        }
    try:
        # Explicit facts are persisted in Postgres and Pinecone. Do not swallow vector errors.
        extracted = extract_facts(req.question)
        for key, value in extracted.items():
            upsert_fact(thread, key, value)
            save_fact(thread, key, value)
        message(thread, "user", req.question)
        workflow.invoke(
            {"question": req.question, "thread_id": thread},
            config={"configurable": {"thread_id": thread}},
        )
        result = _workflow_view(workflow, thread)
        if result["status"] == "completed":
            message(thread, "assistant", result["answer"])
        return result
    except Exception as e:
        logger.exception("Chat workflow failed")
        event(thread, "error", {"error_type": type(e).__name__, "message": str(e)[:300]})
        raise HTTPException(
            status_code=500,
            detail="Workflow failed; inspect server logs and /api/events/{thread_id}.",
        )


@router.post("/approve")
@rius.observe
def approve(req: ApprovalRequest, request: Request):
    workflow = _get_workflow(request)
    state = workflow.get_state({"configurable": {"thread_id": req.thread_id}})
    if not state.interrupts:
        raise HTTPException(status_code=409, detail="No pending approval for this case")
    try:
        workflow.invoke(
            Command(resume={"approved": req.approved}),
            config={"configurable": {"thread_id": req.thread_id}},
        )
    except Exception:
        logger.exception("Approval workflow failed")
        raise HTTPException(status_code=500, detail="Approval failed; inspect server logs.")
    result = _workflow_view(workflow, req.thread_id)
    if result["status"] == "completed":
        message(req.thread_id, "assistant", result["answer"])
    return result
