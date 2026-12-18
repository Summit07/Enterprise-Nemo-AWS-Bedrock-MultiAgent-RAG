# Enterprise Nemo AWS Bedrock MultiAgent RAG Customer Chat System


An enterprise-style customer support application that combines specialized AI agents, retrieval-augmented generation (RAG), durable conversation state, semantic memory, input guardrails, human-in-the-loop approval, and observability.

The project is split into a modular **FastAPI** backend (`backend/`) and a **Next.js 16** frontend (`frontend/`) with Light/Dark/System theme support (`next-themes`) and multi-stage Docker Compose orchestration.

[![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![LangGraph](https://img.shields.io/badge/LangGraph-Multi--Agent-1C3C3C)](https://langchain-ai.github.io/langgraph/)
[![AWS Bedrock](https://img.shields.io/badge/AWS-Bedrock-FF9900?logo=amazonaws&logoColor=white)](https://aws.amazon.com/bedrock/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Pinecone](https://img.shields.io/badge/Pinecone-Vector%20Database-000000)](https://www.pinecone.io/)

---

## Table of Contents

- [Key Features](#key-features)
- [System Architecture & Working Flow](#system-architecture--working-flow)
- [Agent and Workflow Overview](#agent-and-workflow-overview)
- [Technology Stack](#technology-stack)
- [Project Structure](#project-structure)
- [Prerequisites](#prerequisites)
- [Configuration](#configuration)
- [Running the Application](#running-the-application)
  - [Option 1: Docker Compose (Recommended)](#option-1-docker-compose-recommended)
  - [Option 2: Local Development](#option-2-local-development)
- [Using the Next.js Support Console](#using-the-nextjs-support-console)
- [API Reference](#api-reference)
- [Data Model](#data-model)
- [Memory and RAG](#memory-and-rag)
- [Guardrails and Safety](#guardrails-and-safety)
- [Human-in-the-Loop Refund Flow](#human-in-the-loop-refund-flow)
- [Observability](#observability)
- [Testing and Verification](#testing-and-verification)
- [Deployment Considerations](#deployment-considerations)
- [Troubleshooting](#troubleshooting)

---

## Key Features

- **Modular FastAPI Backend (`backend/`)** with clean separation of routes, schemas, core config, database layer, services, and LangGraph agents
- **Next.js 16 Frontend (`frontend/`)** using React 19, TypeScript, Tailwind CSS v4, `next-themes` (Light / Dark / System), and a live multi-tab inspector for all API endpoints
- **Multi-agent orchestration** with LangGraph and supervisor intent routing
- **Order lookup** from PostgreSQL (`orders`, `refund_requests`)
- **Policy retrieval (RAG)** using Amazon Titan Embeddings V2 and Pinecone Serverless
- **Conversational memory** with thread-isolated facts and semantic search
- **Human-in-the-loop approval** for refund decisions via LangGraph `interrupt` / `Command(resume=...)`
- **Durable workflow checkpoints** through `PostgresSaver`
- **NeMo Guardrails + deterministic regex validation**
- **GlassFlow Rius observability** and per-thread structured event tracing
- **Lightweight multi-stage Docker images** for `backend`, `frontend`, and `postgres`

---

## System Architecture & Working Flow

```text
Browser (Next.js 16 UI - http://localhost:3000)
  │
  │  /api/* requests (proxied via next.config.ts BACKEND_URL rewrite)
  ▼
FastAPI Backend (http://localhost:8000)
  │
  ├──► Input Guardrails (backend/services/guardrails.py)
  │      ├── Deterministic regex checks
  │      └── NVIDIA NeMo Guardrails (backend/rails/)
  │
  ├──► Fact Extraction & Memory Persistence
  │      ├── backend/services/facts.py
  │      ├── PostgreSQL (memory_facts)
  │      └── Pinecone (customer-memory namespace, scoped by thread_id)
  │
  └──► LangGraph Workflow (backend/agents/workflow.py)
         │
         ├──► Supervisor Agent (classifies intent, extracts order_id, loads facts & memories)
         │      │
         │      ├──► Order Agent ──────► PostgreSQL (orders)
         │      ├──► Policy Agent ─────► Pinecone RAG (company-policy namespace)
         │      ├──► Approval Agent ───► LangGraph interrupt (Human Review)
         │      └──► Answer Agent ─────► AWS Bedrock (Amazon Nova Lite)
         │
         └──► PostgreSQL Checkpointer (PostgresSaver) & Event Audit Log
```

### End-to-End Request Lifecycle

1. **User sends a message** in the Next.js chat interface (`POST /api/chat`).
2. **Next.js proxy** forwards `/api/*` to the FastAPI backend (`BACKEND_URL`, e.g., `http://backend:8000` in Docker or `http://127.0.0.1:8000` locally).
3. **Guardrails validate** the input (`backend/services/guardrails.py`). Unsafe prompts are logged as `guardrail_blocked` and safely refused.
4. **Fact extraction** (`backend/services/facts.py`) persists user-declared facts (name, preferred language, order ID, notification preference) to PostgreSQL and Pinecone (`customer-memory`).
5. **LangGraph workflow** executes with `PostgresSaver` checkpointing:
   - Status/refund queries hit `order_agent` -> PostgreSQL.
   - Policy/refund queries hit `policy_agent` -> Pinecone (`company-policy`).
   - Eligible refunds pause at `approval_agent` (`status: "approval_required"`).
6. **Frontend Inspector refreshes** automatically after each turn, updating the **Trace** (`/api/events/{thread_id}`), **Memory** (`/api/memory/{thread_id}` and `/api/refund-requests/{thread_id}`), and **Orders** (`/api/orders`) tabs.
7. **Human review** clicks **Approve Refund** or **Reject** (`POST /api/approve`), resuming the checkpointed LangGraph thread and updating PostgreSQL transactionally.


---

## Agent and Workflow Overview

| Component | Responsibility |
|---|---|
| **Supervisor Agent** | Classifies intent (`status`, `refund`, `policy`, `memory`, `general`), extracts `ORD-XXXX`, loads known facts, and searches thread-isolated semantic memory |
| **Order Agent** | Reads order status, amount, delivery state, and refund state from PostgreSQL |
| **Policy Agent** | Retrieves relevant company policy passages from Pinecone (`company-policy`) |
| **Approval Agent** | Pauses refund workflows via `interrupt()` until a human approves or rejects them |
| **Answer Agent** | Builds the final customer-facing response from verified state and retrieved context |
| **PostgreSQL Checkpointer** | Persists LangGraph workflow state so human approval decisions can resume the exact thread |

### Supported Intent Routes

| Customer Intent | Route |
|---|---|
| Order status or delivery question | `Supervisor -> Order -> Answer` |
| Refund request | `Supervisor -> Order -> Policy -> Approval -> Answer` |
| Policy question | `Supervisor -> Policy -> Answer` |
| Memory / conversation recall | `Supervisor -> Memory/History Context -> Answer` |
| General or preference message | `Supervisor -> Answer` |

---

## Technology Stack

| Layer | Technology |
|---|---|
| **Frontend** | Next.js 16 (App Router, Turbopack, Standalone output), React 19, TypeScript, Tailwind CSS v4, `next-themes`, `lucide-react` |
| **Backend API** | FastAPI, Uvicorn, Pydantic v2 & `pydantic-settings` |
| **Agent Orchestration** | LangGraph, LangChain Core, `langgraph-checkpoint-postgres` |
| **LLM & Embeddings** | AWS Bedrock (Amazon Nova Lite & Amazon Titan Embeddings V2) |
| **Vector Database** | Pinecone Serverless (`company-policy` & `customer-memory` namespaces) |
| **Transactional Database** | PostgreSQL 16 (`psycopg3`) |
| **Guardrails** | NVIDIA NeMo Guardrails + deterministic regex validation |
| **Observability** | GlassFlow Rius + PostgreSQL `events` table |
| **Containers** | Docker & Docker Compose (multi-stage `python:3.12-slim`, `node:22-alpine`, `postgres:16-alpine`) |

---

## Project Structure

```text
Enterprise-Nemo-AWS-Bedrock-MultiAgent-RAG/
├── backend/
│   ├── agents/
│   │   ├── __init__.py
│   │   └── workflow.py          # LangGraph StateGraph & agent nodes
│   ├── api/
│   │   ├── __init__.py          # /api router aggregator
│   │   └── routes/
│   │       ├── cases.py         # /events, /knowledge, /orders, /history, /memory, /refund-requests
│   │       ├── chat.py          # /chat, /approve
│   │       └── health.py        # /health
│   ├── core/
│   │   ├── __init__.py
│   │   └── config.py            # Settings, BACKEND_DIR, DATA_DIR, RAILS_DIR
│   ├── data/
│   │   ├── orders.json          # Synthetic order seed data
│   │   └── policies.json        # Company policy seed data
│   ├── db/
│   │   ├── __init__.py
│   │   └── postgres.py          # PostgreSQL schema, seeders & transactional refund logic
│   ├── rails/
│   │   ├── config.yml           # NeMo Guardrails configuration
│   │   └── rails.co             # NeMo input rails flow
│   ├── schemas/
│   │   ├── __init__.py
│   │   └── chat.py              # Pydantic request/response models
│   ├── services/
│   │   ├── aws_client.py        # AWS Bedrock boto3 client
│   │   ├── facts.py             # Explicit fact extraction
│   │   ├── guardrails.py        # Deterministic + NeMo validation
│   │   ├── llm.py               # Amazon Nova Lite wrapper
│   │   └── memory.py            # Pinecone policy RAG & thread-scoped memory
│   ├── .dockerignore
│   ├── Dockerfile               # Multi-stage python:3.12-slim image
│   ├── main.py                  # FastAPI app factory & lifespan
│   ├── requirements.txt         # Python dependencies
│   └── test.py                  # Bedrock smoke test
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   │   ├── globals.css      # Tailwind v4 + dark mode variant
│   │   │   ├── layout.tsx       # Root layout with ThemeProvider
│   │   │   └── page.tsx         # Main page
│   │   ├── components/
│   │   │   ├── SupportWorkspace.tsx  # Chat, approval banner & 4-tab API inspector
│   │   │   ├── ThemeProvider.tsx     # next-themes wrapper
│   │   │   └── ThemeToggle.tsx       # Light / Dark / System switcher
│   │   ├── lib/
│   │   │   └── api.ts           # Typed fetch client for all FastAPI endpoints
│   │   └── types/
│   │       └── api.ts           # TypeScript API interfaces
│   ├── .dockerignore
│   ├── .env.example
│   ├── Dockerfile               # Multi-stage node:22-alpine standalone image
│   ├── next.config.ts           # output: "standalone" + /api/* rewrite proxy
│   ├── package.json
│   └── tsconfig.json
├── .env.example                 # Root environment template
├── docker-compose.yml           # postgres + backend + frontend orchestration
├── LICENSE
└── README.md
```

---

## Prerequisites

- **Docker & Docker Compose** (for containerized setup), or:
- **Python 3.12**, **Node.js 22+**, and **PostgreSQL 14+** (for local development)
- **AWS Account** with Bedrock access to **Amazon Nova Lite** and **Amazon Titan Embeddings V2**
- **Pinecone** account and API key
- Optional: **GlassFlow Rius** API key

---

## Configuration

Copy `.env.example` to `.env` in the repository root and fill in your credentials:

```bash
cp .env.example .env
```

> Never commit `.env`, AWS credentials, database URLs, Pinecone keys, or Rius keys.

### Environment Variable Reference

| Variable | Required | Default | Description |
|---|---|---|---|
| `POSTGRES_USER` | No | `postgres` | PostgreSQL user for Docker Compose |
| `POSTGRES_PASSWORD` | No | `postgres` | PostgreSQL password for Docker Compose |
| `POSTGRES_DB` | No | `enterprise_support` | PostgreSQL database name for Docker Compose |
| `DATABASE_URL` | Yes (local) | — | PostgreSQL URL for local `uvicorn` runs (e.g. `postgresql://postgres:postgres@localhost:5432/enterprise_support`) |
| `DOCKER_DATABASE_URL` | No | `postgresql://postgres:postgres@postgres:5432/enterprise_support` | Optional override for `backend` inside Docker Compose |
| `AWS_ACCESS_KEY_ID` | Depends | — | AWS access key |
| `AWS_SECRET_ACCESS_KEY` | Depends | — | AWS secret key |
| `AWS_SESSION_TOKEN` | No | — | Optional temporary session token |
| `AWS_REGION` | No | `us-east-1` | AWS Bedrock region |
| `BEDROCK_CHAT_MODEL` | No | `amazon.nova-lite-v1:0` | Bedrock chat model ID |
| `BEDROCK_EMBED_MODEL` | No | `amazon.titan-embed-text-v2:0` | Bedrock embedding model ID |
| `PINECONE_API_KEY` | Yes | — | Pinecone API key |
| `PINECONE_INDEX` | No | `enterprise-multi-agent` | Pinecone index name (`1024`-dim cosine) |
| `PINECONE_CLOUD` | No | `aws` | Pinecone serverless cloud |
| `PINECONE_REGION` | No | `us-east-1` | Pinecone serverless region |
| `ENABLE_NEMO` | No | `true` | Enables NeMo Guardrails input classification |
| `RIUS_API_KEY` | No | — | Enables GlassFlow Rius observability when set |
| `RIUS_SERVICE_NAME` | No | `enterprise-multi-agent` | Rius service name |
| `RIUS_CAPTURE_CONTENT` | No | `false` | Capture request content in Rius |
| `BACKEND_URL` | No | `http://127.0.0.1:8000` | Next.js `/api/*` rewrite target (`http://backend:8000` in Docker) |

---

## Running the Application

### Option 1: Docker Compose (Recommended)

Builds lightweight multi-stage images for `backend` (`python:3.12-slim`) and `frontend` (`node:22-alpine` standalone), and starts `postgres:16-alpine`:

```bash
docker compose up --build
```

- **Next.js Frontend**: http://localhost:3000
- **FastAPI Backend**: http://localhost:8000
- **Swagger API Docs**: http://localhost:8000/docs

> Note: `docker-compose.yml` automatically connects `backend` to `postgres:5432` even if your `.env` `DATABASE_URL` points to `localhost:5432` for local development.

### Option 2: Local Development

#### 1. Start the FastAPI Backend

From the repository root:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
uvicorn backend.main:app --reload --host 0.0.0.0 --port 8000
```

Startup automatically creates PostgreSQL tables, seeds `backend/data/orders.json` and `backend/data/policies.json`, initializes `PostgresSaver` checkpointing, and indexes policies into Pinecone.

#### 2. Start the Next.js 16 Frontend

In a separate terminal:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:3000.

---

## Using the Next.js Support Console

1. **System Health & Theme**:
   - The top bar displays live backend status (`GET /api/health`) and Pinecone index info.
   - Use the **Light / Dark / System** toggle (`next-themes`) to switch themes.
2. **Customer Chat (`POST /api/chat`)**:
   - Click any quick-prompt chip (e.g. `Where is ORD-1002?`, `Refund ORD-1002`, `What is your return policy?`) or type your own message.
   - Load an existing conversation anytime by entering a `thread_id` in the header (`GET /api/history/{thread_id}`), or click **New Case** to start fresh.
3. **Human-in-the-Loop Refund Review (`POST /api/approve`)**:
   - When a refund requires review, an approval banner appears above the input bar with **Approve Refund** and **Reject** actions.
4. **Right-Hand Inspector Panels**:
   - **Trace** (`GET /api/events/{thread_id}`): Real-time timeline of `supervisor`, `order_agent`, `policy_agent`, `approval_decision`, `answer_agent`, and `guardrail_blocked` events.
   - **Memory** (`GET /api/memory/{thread_id}` & `GET /api/refund-requests/{thread_id}`): Thread-isolated extracted facts and refund request audit records.
   - **Orders** (`GET /api/orders`): Synthetic order table with one-click **Track** and **Refund** buttons.
   - **Policies** (`GET /api/knowledge`): Pinecone-indexed policy documents with one-click **Ask** buttons.

---

## API Reference

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Backend readiness, Pinecone index, and memory namespace |
| `POST` | `/api/chat` | Start or continue a support conversation (`{"question":"...","thread_id":"optional"}`) |
| `POST` | `/api/approve` | Approve or reject a pending refund (`{"thread_id":"...","approved":true}`) |
| `GET` | `/api/events/{thread_id}` | Agent execution event trace |
| `GET` | `/api/history/{thread_id}` | Stored conversation history |
| `GET` | `/api/memory/{thread_id}` | Extracted facts for a thread |
| `GET` | `/api/refund-requests/{thread_id}` | Refund requests and decisions |
| `GET` | `/api/orders` | Synthetic order records |
| `GET` | `/api/knowledge` | Seeded policy documents |

---

## Data Model

PostgreSQL tables created by [backend/db/postgres.py](backend/db/postgres.py):

| Table | Purpose |
|---|---|
| `orders` | Synthetic order records and refund state |
| `messages` | Thread conversation history |
| `events` | Supervisor, agent, approval, and error events |
| `refund_requests` | Pending and completed refund decisions |
| `memory_facts` | Explicitly extracted per-thread facts |
| `knowledge_documents` | Policy source documents |

LangGraph also creates its own PostgreSQL checkpoint tables for durable workflow state. Seed data is loaded idempotently from [backend/data/orders.json](backend/data/orders.json) and [backend/data/policies.json](backend/data/policies.json).

---

## Memory and RAG

- **Policy RAG**: Policy documents are embedded with Amazon Titan Embeddings V2 (`1024`-dim) and stored in Pinecone's `company-policy` namespace.
- **Explicit Memory**: User-declared facts (name, favorite programming language, order ID, notification preference) are saved to PostgreSQL and Pinecone's `customer-memory` namespace, filtered by `thread_id` for strict thread isolation.

---

## Guardrails and Safety

1. **Deterministic regex checks** block secret disclosure, instruction overrides, approval bypass, and cross-customer data requests.
2. **NeMo Guardrails** (`backend/rails/`) classifies unsafe inputs before LangGraph execution.
3. Additional protections include a 2,000-character message limit, pending-approval thread locking, and grounded RAG/memory prompts.

---

## Human-in-the-Loop Refund Flow

```text
Customer refund request
  -> Create or reuse pending refund request
  -> LangGraph interrupt (status: "approval_required")
  -> Reviewer clicks Approve or Reject in UI (POST /api/approve)
  -> Resume workflow -> Transactional PostgreSQL update -> Final answer
```

| Order State | Outcome |
|---|---|
| Already refunded | `already_refunded` |
| Delivered | `needs_return_review` |
| Not delivered and not refunded | `approved` or `rejected` |

---

## Observability

Structured events are recorded in PostgreSQL (`GET /api/events/{thread_id}`). When `RIUS_API_KEY` is set, GlassFlow Rius observes chat and approval workflows.

---

## Testing and Verification

- **Backend syntax check**:
  ```bash
  python3 -m compileall -q backend
  ```
- **Bedrock LLM smoke test**:
  ```bash
  python -m backend.test
  ```
- **Frontend type-check & production build**:
  ```bash
  cd frontend && npx tsc --noEmit && npm run build
  ```
- **Docker Compose validation**:
  ```bash
  docker compose config -q
  ```

---

## Deployment Considerations

Before deploying to production:
- Add authentication and role-based reviewer authorization
- Protect `/api/orders`, `/api/memory`, `/api/history`, `/api/refund-requests`, and `/api/events`
- Restrict `CORS_ORIGINS` to approved frontend domains
- Use HTTPS, a secret manager, and private database networking

---

## Troubleshooting

- **`DATABASE_URL is required` or `Connection refused` on `127.0.0.1:5432`**:
  - Locally: ensure PostgreSQL is running and `DATABASE_URL` in `.env` points to `localhost:5432`.
  - In Docker Compose: `docker-compose.yml` uses `postgres:5432` automatically via `DOCKER_DATABASE_URL`.
- **Pinecone index dimension mismatch**: Ensure the index uses `1024` dimensions and `cosine` metric.
- **AWS credential errors**: Verify `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, and Bedrock model access.
- **Chat returns `409 Conflict`**: Resolve the pending refund approval banner (or `POST /api/approve`) before sending another message in the same thread.

