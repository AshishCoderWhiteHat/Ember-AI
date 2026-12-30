# EMBER — Architecture & Phase 1 Design Decisions

> **Learn Smarter. Think Deeper. Go Further.**

## 1. System Overview

EMBER is an adaptive, multi-provider Generative AI study assistant built with a clean separation between presentation, HTTP API, AI provider abstraction, prompt engineering, and local persistence.

```
┌─────────────────────────────────────────────────────────────┐
│                   Frontend (React + Vite)                   │
│  Tailwind CSS v4 · React Router · Axios · SSE Fetch Stream  │
│  Dashboard · AI Study Tutor · Phase-Gated Roadmap Views     │
└────────────────────────────┬────────────────────────────────┘
                             │ HTTP / JSON + SSE (/api/v1/*)
                             ▼
┌─────────────────────────────────────────────────────────────┐
│                    Backend (FastAPI)                        │
│  Routers: health · ollama · chat / conversations / stats    │
│  Service Layer: ChatService (history, mode prompts, DB)     │
│  Prompt Engine: tutor_prompts.py (7 academic modes)         │
├─────────────────────────────────────────────────────────────┤
│  AI Provider Interface (app/ai/base_provider.py)            │
│    ├── OllamaProvider (Phase 1 — Local HTTP + streaming)    │
│    ├── GeminiProvider (Phase 3 — Cloud, user API key)       │
│    └── ProviderManager (Phase 3 — Adaptive selection)       │
└───────────────────┬─────────────────────────┬───────────────┘
                    │                         │
                    ▼                         ▼
        ┌──────────────────────┐  ┌──────────────────────┐
        │   Local Ollama API   │  │   SQLite Database    │
        │  127.0.0.1:11434     │  │   storage/ember.db   │
        └──────────────────────┘  └──────────────────────┘
```

## 2. Key Architectural Decisions

1. **Abstract `BaseAIProvider` from Day 1**  
   Defining `BaseAIProvider` in Phase 1 ensures `GeminiProvider` (Phase 3) and `ProviderManager` can plug in cleanly without changing `ChatService`, API contracts, or the React UI.

2. **Server-Sent Events (SSE) for Streaming**  
   `POST /api/v1/chat/stream` streams NDJSON chunks from Ollama directly to the browser as SSE `meta`, `token`, `done`, and `error` events. Both the user prompt and completed assistant message are persisted in SQLite.

3. **Zero Hardcoded Statuses or Fake AI Output**  
   `/api/v1/health`, `/api/v1/ollama/status`, and `/api/v1/ollama/models` always query SQLite and the live local Ollama HTTP API. If Ollama is unreachable, the UI surfaces an honest degraded/offline state and actionable error message.

4. **Embedding Model Awareness**  
   Local embedding models (e.g., `all-minilm:latest`, `nomic-embed-text`) are tagged with `is_embedding_model=true` so the chat selector defaults to a real chat model (such as `llama3.2:3b`) while surfacing installed embedding models as ready for Phase 4 RAG.

5. **Consistent Storage Path Resolution**  
   Relative `DATABASE_URL` values resolve against `backend/`, landing reliably in `storage/ember.db` regardless of the caller's working directory.

6. **Privacy-First Local Design**  
   Phase 1 runs exclusively on `127.0.0.1`. Conversations, notes, and future uploaded PDFs never leave the machine. Cloud fallback in Phase 3 will require explicit user consent before sending document content.

7. **Honest Phase Gating**  
   Sidebar navigation mirrors the full EMBER product map, while Phases 2–6 routes render clear roadmap status views with zero fake metrics or dead buttons.
