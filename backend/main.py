"""FastAPI application entrypoint: real cloud services, durable conversation, isolated Pinecone memory."""
from contextlib import asynccontextmanager
import rius
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from langgraph.checkpoint.postgres import PostgresSaver
from backend.agents.workflow import build
from backend.api import api_router
from backend.core.config import FRONTEND_DIR, settings
from backend.db.postgres import event, init, policies
from backend.services.memory import seed_policies


@asynccontextmanager
async def lifespan(app: FastAPI):
    if not settings.database_url:
        raise RuntimeError("DATABASE_URL is required")
    init()
    if settings.rius_api_key:
        rius.init(
            api_key=settings.rius_api_key,
            service_name=settings.rius_service_name,
            capture_content=settings.rius_capture_content,
        )
    checkpoint_ctx = PostgresSaver.from_conn_string(settings.database_url)
    checkpointer = checkpoint_ctx.__enter__()
    try:
        checkpointer.setup()
        app.state.workflow = build(checkpointer)
        # Fail startup loudly if Pinecone/Bedrock ingestion cannot initialize.
        result = seed_policies(policies())
        event("system", "knowledge_seeded", result)
        yield
    finally:
        app.state.workflow = None
        checkpoint_ctx.__exit__(None, None, None)


def create_app() -> FastAPI:
    application = FastAPI(
        title="Enterprise Multi-Agent Support",
        version="1.0.0",
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    application.include_router(api_router)

    static_dir = FRONTEND_DIR / "static"
    templates_dir = FRONTEND_DIR / "templates"
    if static_dir.exists():
        application.mount("/static", StaticFiles(directory=static_dir), name="static")
    if templates_dir.exists():
        templates = Jinja2Templates(directory=templates_dir)

        @application.get("/", include_in_schema=False)
        def home(request: Request):
            return templates.TemplateResponse(request, "index.html", {})

    return application


app = create_app()
