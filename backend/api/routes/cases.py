"""Case inspection, knowledge base, order, memory, and audit endpoints."""
from fastapi import APIRouter
from backend.core.config import settings
from backend.db.postgres import connect, facts, history, policies

router = APIRouter(tags=["cases"])


@router.get("/events/{thread_id}")
def events(thread_id: str):
    with connect() as c:
        rows = c.execute(
            "SELECT kind,detail,created_at FROM events WHERE thread_id=%s ORDER BY created_at",
            (thread_id,),
        ).fetchall()
    return [
        {
            "kind": r["kind"],
            "detail": r["detail"],
            "created_at": r["created_at"].isoformat(),
        }
        for r in rows
    ]


@router.get("/knowledge")
def knowledge():
    return {
        "documents": [{"id": d["id"], "title": d["title"]} for d in policies()],
        "source": "pinecone",
    }


@router.get("/orders")
def orders():
    # Local teaching dashboard only: protect this endpoint before internet deployment.
    with connect() as c:
        rows = c.execute(
            "SELECT id,status,amount,refunded FROM orders ORDER BY id"
        ).fetchall()
    return {"orders": [dict(r, amount=float(r["amount"])) for r in rows]}


@router.get("/history/{thread_id}")
def conversation_history(thread_id: str):
    return history(thread_id)


@router.get("/memory/{thread_id}")
def memory_info(thread_id: str):
    # Never expose this unauthenticated in public deployments.
    return {
        "thread_id": thread_id,
        "facts": facts(thread_id),
        "namespace": "customer-memory",
        "index": settings.pinecone_index,
    }


@router.get("/refund-requests/{thread_id}")
def refund_requests(thread_id: str):
    # Development-only: do not expose this endpoint without authentication.
    with connect() as c:
        rows = c.execute(
            "SELECT id,order_id,decision,amount,created_at,decided_at "
            "FROM refund_requests WHERE thread_id=%s ORDER BY created_at DESC",
            (thread_id,),
        ).fetchall()
    return [
        {
            "id": str(r["id"]),
            "order_id": r["order_id"],
            "decision": r["decision"],
            "amount": float(r["amount"]),
            "created_at": r["created_at"].isoformat(),
            "decided_at": r["decided_at"].isoformat() if r["decided_at"] else None,
        }
        for r in rows
    ]
