# EMBER — Comprehensive Read-Only Project Audit Report

> **Audit Mode:** Strictly read-only inspection. Zero application files were modified, created, deleted, installed, refactored, or deployed during the audit. No secret values or API keys were printed or exposed.  
> **Workspace Audited:** `d:\EMBER AI`  
> **Evidence Basis:** Direct file inspection, OpenAPI route enumeration, read-only metadata checks on `storage/`, and earlier session verification logs (clearly distinguished from checks skipped to preserve read-only integrity).

---

## Executive Summary

EMBER is a remarkably cohesive, modular, locally runnable Generative AI study assistant with **all 9 planned product views implemented end-to-end** across React/Vite/Tailwind and FastAPI/SQLAlchemy/ChromaDB. Core features—streaming Ollama tutoring, multi-format local RAG (`PDF`, `PPTX`, `DOCX`, `TXT`, `MD`) with page/slide citations, hardware detection, live 3-second resource monitoring, optional Google Gemini integration with strict cloud-document consent gating, Smart Notes, Summarizer, JSON-validated Quiz Center, Flashcards, and Recharts Study Analytics—are genuinely implemented rather than mocked.

The project is **strong for an academic / single-user local Generative AI project**, **not yet ready for public multi-user web deployment** (no authentication, no `user_id` isolation, plaintext local key JSON, no Alembic migrations, no Docker/CI/CD, no structured logging, and zero frontend tests), and **strongly positioned for future desktop packaging (Tauri)**.

---

## Overall Project Completion Estimate

| Area | Weight | Evidence-Based Score | Weighted Contribution |
| :--- | :---: | :---: | :---: |
| Project Structure & Docs | 5% | 75% (clean modularity, stale `docs/ARCHITECTURE.md` & orphaned `ModuleRoadmap.jsx`) | 3.75% |
| Frontend (9 Pages + UX) | 20% | 88% (all 9 live, responsive, states handled; minor chunking/dup Markdown/doc chat persistence gaps) | 17.60% |
| Backend API & Validation | 15% | 82% (32 routes, Pydantic schemas, SQLAlchemy; missing logging, global error handler, migrations) | 12.30% |
| Generative AI Integration | 15% | 85% (real Ollama + Gemini REST, provider manager, SSE streaming; Gemini live call unverified in audit) | 12.75% |
| Hardware & Live Monitoring | 10% | 95% (real `psutil`, `nvidia-smi`, Ollama `/api/ps`, distinct RSS vs system RAM, visibility-aware polling) | 9.50% |
| RAG & Document Intelligence | 15% | 88% (real PyMuPDF/PPTX/DOCX, chunking, local embeddings, ChromaDB, citations, abstention; no OCR or doc chat persistence) | 13.20% |
| Study Tools & Analytics | 10% | 92% (Notes, Summarizer, Quizzes, Flashcards, Analytics all persisted; unused `is_bookmarked`) | 9.20% |
| Security, Privacy & Testing | 10% | 62% (21 backend tests pass historically, strict consent gate, `.gitignore` solid; plaintext key file, no auth, no magic-byte check, no frontend tests) | 6.20% |
| **Overall Local Academic MVP** | **100%** | — | **~84.5% (~85%)** |

*(For **production multi-user web deployment**, readiness is substantially lower — scored separately under Web Deployment Readiness.)*

### Status Label Legend

- **COMPLETE** — Implemented and verified.
- **PARTIAL** — Some functionality exists.
- **UI ONLY** — Interface exists without working backend functionality.
- **MISSING** — Not implemented.
- **BROKEN** — Exists but has errors.
- **NOT VERIFIED** — Cannot establish functionality from available evidence.

---

## Complete Feature Checklist

### 1. Project Structure Audit

| Item | Status | Evidence / Notes |
| :--- | :---: | :--- |
| [x] Complete folder structure inspected | COMPLETE | Clean split: `frontend/`, `backend/app/{ai,api,core,database,hardware,models,prompts,rag,schemas,services}/`, `storage/`, `tests/`, `docs/`. |
| [x] Frontend & backend directories | COMPLETE | `d:\EMBER AI\frontend`, `d:\EMBER AI\backend`. |
| [x] Major modules identified | COMPLETE | All 9 modules mapped cleanly across routers, services, schemas, and pages. |
| [x] `package.json` & `requirements.txt` | COMPLETE | Verified both files; small footprint. |
| [ ] Unused or duplicate dependencies | PARTIAL | `numpy` in `backend/requirements.txt` is not directly imported in `backend/app/` (transitive via ChromaDB). `recharts@2.15.0` is deprecated (v3 exists). |
| [ ] `.env.example` & config files | PARTIAL | Present in both `backend/.env.example` and `frontend/.env.example`. Version drift: `.env.example` lists `0.1.0` vs `backend/app/core/config.py` `0.2.0` (`PHASE` still says `"Phase 1 + Document Intelligence (RAG)"`). |
| [x] README documentation | COMPLETE | `README.md` documents setup, startup, tests, and roadmap. |
| [ ] Missing important files | PARTIAL | Missing: `Dockerfile`, `docker-compose.yml`, `alembic.ini`/`migrations/`, `.github/workflows/`, `eslint.config.*`, frontend test config, `LICENSE`. `docs/ARCHITECTURE.md` is stale (Phase 1 only). |
| [ ] Modularity & code organization | PARTIAL | Clean layered backend. Minor tech debt: orphaned `frontend/src/pages/ModuleRoadmap.jsx` and duplicated Markdown parsing in `ChatMessage.jsx` vs `MarkdownBlock.jsx`. |

---

## Frontend Audit

| Item | Status | Evidence / Notes |
| :--- | :---: | :--- |
| [x] React & Vite configuration | COMPLETE | `frontend/vite.config.js` with `/api` proxy to `127.0.0.1:8000`. |
| [x] Tailwind CSS configuration | COMPLETE | Tailwind v4 via `@tailwindcss/vite` and design tokens in `frontend/src/index.css`. |
| [x] React Router implementation | COMPLETE | `frontend/src/App.jsx` wires all 9 routes + catch-all `<Navigate to="/" replace />`. |
| [x] Navigation & sidebar | COMPLETE | `frontend/src/components/Sidebar.jsx` collapsible desktop rail + mobile drawer; all 9 links active, empty Planned Modules section hidden. |
| [x] Dashboard | COMPLETE | `frontend/src/pages/Dashboard.jsx` — live health, Ollama models, conversations, documents, completed quizzes. |
| [x] AI Tutor interface | COMPLETE | `frontend/src/pages/AiTutor.jsx` — SSE streaming, 7 study modes, model picker, persistent history, stop button, delete. |
| [x] Document management interface | COMPLETE | `frontend/src/pages/Documents.jsx` — drag/drop upload, scope checkboxes, streaming cited Q&A, expandable excerpts. *(Chat turns in this page are ephemeral React state only.)* |
| [x] Notes Generator | COMPLETE | `frontend/src/pages/NotesGenerator.jsx` — length/difficulty, doc grounding, copy, saved CRUD. |
| [x] Summarizer | COMPLETE | `frontend/src/pages/Summarizer.jsx` — 6 styles, pasted text/topic/docs, copy, saved CRUD. |
| [x] Quiz Center | COMPLETE | `frontend/src/pages/QuizCenter.jsx` — MCQ/TF/Short/Mixed, auto-grade, explanations, retake, best score. |
| [x] Flashcards | COMPLETE | `frontend/src/pages/Flashcards.jsx` — flip card, hints, Prev/Next, Known/Revise persistence, filters. |
| [x] Study Analytics | COMPLETE | `frontend/src/pages/StudyAnalytics.jsx` — Recharts AreaChart & stacked BarChart, weak topics, recent history. |
| [x] AI Settings | COMPLETE | `frontend/src/pages/AiSettings.jsx` + `frontend/src/components/LiveResourceMonitoring.jsx`. |
| [x] Loading / Error / Empty states | COMPLETE | Handled cleanly across all 9 pages with `Toast.jsx` & inline alerts. |
| [x] Responsive design | COMPLETE | Mobile drawer, grid breakpoints, scrollable side panels. *(Visual browser layout not re-tested in this audit.)* |
| [ ] Form validation | PARTIAL | Client-side disabled buttons & required checks exist; limited inline field-level error messages (e.g., invalid file extension only surfaces after upload response). |
| [x] API integration & state | COMPLETE | `frontend/src/api/client.js`, `frontend/src/context/SystemContext.jsx`, `frontend/src/context/ThemeContext.jsx`. |
| [x] Functional buttons & controls | COMPLETE | No dead or placeholder controls found across active pages. |
| [x] Consistent EMBER branding | COMPLETE | `EMBER` wordmark, tagline, `frontend/src/components/EmberLogo.jsx`, charcoal `#111214/#191B1F/#202329` + warm amber `#F59E0B/#EA8A36`. |

---

## Backend Audit

| Item | Status | Evidence / Notes |
| :--- | :---: | :--- |
| [x] FastAPI structure & endpoint organization | COMPLETE | `backend/app/main.py` + `backend/app/api/router.py` aggregating 8 domain routers. |
| [x] Pydantic schemas | COMPLETE | 7 schema modules under `backend/app/schemas/`. |
| [x] SQLAlchemy models & DB connections | COMPLETE | 3 model files (`conversation.py`, `document.py`, `study.py`), SQLite engine in `backend/app/database/session.py`. |
| [x] Input validation | COMPLETE | Pydantic `Field` constraints (`min_length`, `max_length`, `ge`, `le`, `Literal`). |
| [ ] Exception handling | PARTIAL | Routes map `ProviderError`/`LookupError`/`ValueError`, but several files use broad `except Exception` (12 matches), and `main.py` has no global unhandled-exception handler. |
| [ ] Logging | MISSING | **0 matches** for `logging`, `logger`, or `print(` across `backend/app/`. |
| [x] CORS configuration | COMPLETE | Env-driven `CORS_ORIGINS` list defaulting to localhost `5173`. |
| [ ] File upload handling | PARTIAL | Extension allowlist, UUID filename, 25 MB limit in `backend/app/services/document_service.py`; however reads entire upload into memory (`await upload.read()`) *before* size check and lacks MIME/magic-byte validation. |
| [x] API response consistency | COMPLETE | Typed `response_model` on routes, HTTP status codes (`201`, `204`, `400`, `403`, `404`, `413`, `502`, `503`, `504`). |
| [ ] Backend security | PARTIAL | Local-only bind (`127.0.0.1`), masked API keys, strict cloud consent; missing auth, rate limiting, security headers, encrypted secret store. |
| [x] API documentation & health check | COMPLETE | FastAPI OpenAPI (`/docs`, `/redoc`, `/openapi.json`) + `GET /api/v1/health`. |

### Discovered API Endpoints (32 Operations from `app.openapi()['paths']`)

| Methods | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/` | App metadata root |
| `GET` | `/api/v1/health` | Live SQLite + Ollama health check |
| `GET` | `/api/v1/ollama/status` | Ollama reachability & version |
| `GET` | `/api/v1/ollama/models` | Installed local models with `is_embedding_model` flag |
| `GET` | `/api/v1/dashboard/stats` | Live counts + recent chats & documents |
| `GET` | `/api/v1/chat/modes` | 7 academic tutor prompt modes |
| `GET` | `/api/v1/conversations` | List saved conversations |
| `GET`, `DELETE` | `/api/v1/conversations/{conversation_id}` | Conversation detail & deletion |
| `POST` | `/api/v1/chat` | Non-streaming AI tutor completion |
| `POST` | `/api/v1/chat/stream` | SSE streaming AI tutor completion |
| `GET` | `/api/v1/documents/config` | Supported extensions, max MB, embedding model status |
| `GET` | `/api/v1/documents` | List uploaded/indexed documents |
| `POST` | `/api/v1/documents/upload` | Upload & index document locally |
| `DELETE` | `/api/v1/documents/{document_id}` | Delete document, vectors, and metadata |
| `POST` | `/api/v1/documents/ask` | Non-streaming grounded RAG Q&A |
| `POST` | `/api/v1/documents/ask/stream` | SSE streaming grounded RAG Q&A |
| `GET` | `/api/v1/hardware` | Live backend hardware profile |
| `GET` | `/api/v1/hardware/recommendations` | Hardware-aware model recommendations & fit |
| `GET` | `/api/v1/system/monitoring` | Live RAM, backend RSS, Ollama process/loaded models, GPU metrics |
| `GET`, `PUT` | `/api/v1/settings/ai` | Read/update provider mode, models, masked key, privacy flag |
| `POST` | `/api/v1/settings/gemini/test` | Live Gemini key connectivity probe |
| `GET`, `POST` | `/api/v1/study/notes` | List & generate Smart Notes |
| `DELETE` | `/api/v1/study/notes/{note_id}` | Delete a Smart Note |
| `GET`, `POST` | `/api/v1/study/summaries` | List & generate Summaries |
| `DELETE` | `/api/v1/study/summaries/{summary_id}` | Delete a Summary |
| `GET`, `POST` | `/api/v1/study/quizzes` | List & generate JSON-validated Quizzes |
| `GET`, `DELETE` | `/api/v1/study/quizzes/{quiz_id}` | Get public quiz (without answer leak) or delete quiz |
| `POST` | `/api/v1/study/quizzes/{quiz_id}/submit` | Submit & auto-grade quiz attempt |
| `GET`, `POST` | `/api/v1/study/flashcards/decks` | List & generate Flashcard decks |
| `GET`, `DELETE` | `/api/v1/study/flashcards/decks/{deck_id}` | Get deck detail or delete deck |
| `PATCH` | `/api/v1/study/flashcards/{card_id}` | Update flashcard review status (`known` / `needs_revision`) |
| `GET` | `/api/v1/analytics/overview` | KPIs, quiz trend, weak topics, 14-day activity, recent history |

---

## Generative AI Audit

| Item | Status | Evidence / Notes |
| :--- | :---: | :--- |
| [x] AI provider abstraction | COMPLETE | `backend/app/ai/base_provider.py` defines `BaseAIProvider`. |
| [x] Provider manager | COMPLETE | `backend/app/ai/provider_manager.py`. |
| [x] Automatic / manual provider selection | COMPLETE | `auto`, `ollama`, `gemini` supported in backend & UI. |
| [x] Model selection & availability checks | COMPLETE | Dynamic model listing from Ollama & Gemini; embedding vs chat split. |
| [x] Streaming responses | COMPLETE | Real SSE streaming in both AI Tutor and Documents Q&A. |
| [x] Conversation history | COMPLETE | Last 24 turns passed as context in `backend/app/services/chat_service.py`. |
| [x] Prompt templates | COMPLETE | `tutor_prompts.py`, `rag_prompts.py`, `study_prompts.py`. |
| [x] Structured AI outputs | COMPLETE | `backend/app/services/json_parser.py` + Pydantic validation + 1 repair retry for quizzes & flashcards. |
| [x] AI error & rate-limit handling | COMPLETE | Explicit mapping for `401/403` invalid key, `429` quota/rate limit, `404` model missing, timeouts, connection refused. |
| [x] Cloud fallback behavior | COMPLETE | `auto` tries Ollama first; falls back to Gemini only if configured AND (for documents) `allow_cloud_documents=True`. |
| [ ] API key security | PARTIAL | Kept off frontend & masked (`AIza...xxxx`); passed via header, not URL; stored in **plaintext** inside gitignored `storage/ai_settings.json`. |

---

## Ollama and Gemini Integration

| Provider | Status | Verification Distinction & Evidence |
| :--- | :---: | :--- |
| **Ollama (Local)** | COMPLETE | `backend/app/ai/ollama_provider.py` — live HTTP `/api/tags`, `/api/version`, `/api/chat` (stream & sync), `/api/embed`. **Verified live** in session (`v0.40.18` at `http://127.0.0.1:11434`, `llama3.2:3b`, `all-minilm:latest`). |
| **Google Gemini (Cloud)** | PARTIAL | `backend/app/ai/gemini_provider.py` — real `v1beta` REST client using `x-goog-api-key` header, live model list (`gemini-3.6-flash` default), SSE streaming. Read-only metadata inspection confirmed `storage/ai_settings.json` has `has_gemini_key: True`, `provider_mode: auto`, `gemini_model: gemini-3.6-flash`, `allow_cloud_documents: False`. **Live API response NOT VERIFIED** in this read-only audit (no external calls were executed and no keys were inspected). |

*(Genuine multi-provider architecture is implemented in code, not just represented in the UI.)*

---

## Hardware Detection Audit

| Item | Status | Evidence / Notes |
| :--- | :---: | :--- |
| [x] CPU detection | COMPLETE | `backend/app/hardware/detector.py` via `winreg`/`platform`/`psutil`. |
| [x] Operating system detection | COMPLETE | `backend/app/hardware/detector.py` via `platform`. |
| [x] Total / Used / Available RAM | COMPLETE | `psutil.virtual_memory()` in both `detector.py` & `monitor.py`. |
| [x] GPU detection & driver | COMPLETE | Live `nvidia-smi` parsing with CPU-only fallback. |
| [x] Total / Used / Available VRAM & utilization | COMPLETE | Live `nvidia-smi` telemetry in `monitor.py`. |
| [x] Ollama process monitoring | COMPLETE | `backend/app/hardware/monitor.py` sums RSS across matching Ollama processes + queries `/api/ps` for VRAM/RAM per loaded model. |
| [x] EMBER backend memory monitoring | COMPLETE | Uses `psutil.Process(os.getpid()).memory_info().rss` — strictly distinct from system RAM (verified: 47.7 MB vs 15.71 GB in prior live snapshot). |
| [x] Model recommendations & compatibility checks | COMPLETE | `backend/app/ai/model_selector.py` classifies `high_vram`/`mid_vram`/`entry_vram`/`cpu_only` and `fits_comfortably`/`tight_fit`/`exceeds_vram`. |
| [ ] Resource-aware provider selection | PARTIAL | Recommendations suggest `gemini` on CPU-only hardware, but `ProviderManager` `auto` mode itself does not auto-switch based on live free RAM/VRAM pressure. |

**Memory Distinction Verification:** Confirmed that system-wide RAM consumption is correctly distinguished from EMBER backend process RSS and Ollama process RSS (prior live snapshot: System RAM `11.43 / 15.71 GB`, EMBER Backend RSS `47.7 MB`, Ollama RSS `76.1 MB` across 2 processes, loaded models `[]` / `idle`). Polling runs every 3s on `AiSettings.jsx` and stops on unmount or when tab visibility is hidden.

---

## RAG and PDF Intelligence Audit

| Item | Status | Evidence / Notes |
| :--- | :---: | :--- |
| [ ] Multi-format upload & validation | PARTIAL | `.pdf`, `.pptx`, `.docx`, `.txt`, `.md` up to 25 MB; extension allowlist only (no magic-byte check). |
| [x] PDF text extraction & page numbers | COMPLETE | `backend/app/rag/extractor.py` using `pymupdf` (1-indexed `Page` labels). *(No OCR for scanned image PDFs.)* |
| [x] PPTX / DOCX / TXT / MD extraction | COMPLETE | `python-pptx` (including speaker notes & tables, `Slide` labels), `python-docx`, and plain UTF-8/latin-1 text (`Section` labels). |
| [x] Document chunking | COMPLETE | `backend/app/rag/chunker.py` overlapping boundary-aware chunks (900/180 chars) retaining citation metadata. |
| [x] Embedding generation | COMPLETE | `backend/app/rag/embeddings.py` calls local Ollama `/api/embed` (`all-minilm:latest`, 384-dim). |
| [x] ChromaDB integration & persistence | COMPLETE | `backend/app/rag/vector_store.py` persistent cosine collection in `storage/chroma_db/`. |
| [x] Semantic retrieval & relevance | COMPLETE | Cosine distance converted to similarity score; filtered against `RAG_MIN_SIMILARITY=0.22`. |
| [x] Context construction & citations | COMPLETE | `backend/app/prompts/rag_prompts.py` builds labeled excerpts + UI displays expandable source cards with match %. |
| [x] Document-based Q&A & multi-PDF support | COMPLETE | Chroma `where={"document_id": {"$in": ...}}` filtering wired to checkboxes. |
| [x] Source citations & page-level references | COMPLETE | Filename + `Page X` / `Slide Y` / `Section Z` + relevance % + excerpt. |
| [x] Handling unsupported questions | COMPLETE | `RAG_MIN_SIMILARITY=0.22` threshold + strict abstention prompt (verified live against cookie recipe query). |
| [x] Document deletion & cleanup | COMPLETE | Deletes vectors from ChromaDB, file from `storage/documents/`, and SQLite row. |

**Verdict:** **Genuine RAG is implemented** — documents are never dumped raw into an LLM prompt.

---

## Study Features Audit

| Feature | Status | Notes |
| :--- | :---: | :--- |
| [x] AI academic tutor | COMPLETE | Streaming SSE chat with local/cloud routing (`AiTutor.jsx`). |
| [x] Beginner / intermediate / advanced explanations | COMPLETE | Prompt modes in `backend/app/prompts/tutor_prompts.py`. |
| [x] ELI5 mode | COMPLETE | Implemented in `tutor_prompts.py`. |
| [x] Notes generation | COMPLETE | All 8 structured sections, short/detailed, difficulty, optional doc grounding (`NotesGenerator.jsx`). |
| [x] Summarization | COMPLETE | 6 styles from pasted text, topic, or uploaded documents (`Summarizer.jsx`). |
| [x] MCQ generation | COMPLETE | JSON-validated options & answer matching (`study_service.py`). |
| [x] True/false questions | COMPLETE | JSON-validated `True`/`False` normalization. |
| [x] Short-answer questions | COMPLETE | Generated and validated. |
| [ ] Automatic quiz evaluation | PARTIAL | Exact match for MCQ/TF; **heuristic keyword-overlap (`>= 0.6`) for short answers** (no semantic/LLM rubric grading). |
| [x] Answer explanations | COMPLETE | Returned after submission in `QuizAttemptResponse`. |
| [x] Flashcard generation | COMPLETE | JSON-validated deck creation with optional hint (`Flashcards.jsx`). |
| [x] Flashcard revision | COMPLETE | Flip interaction, Prev/Next, `known`/`needs_revision` status persistence, filters. *(Existing `is_bookmarked` column unused in API/UI.)* |
| [x] Study analytics | COMPLETE | Recharts quiz score trend, 14-day activity bar chart, weak-topic detection `< 70%` (`StudyAnalytics.jsx`). |
| [x] Learning progress tracking | COMPLETE | Flashcard mastery %, quiz scores, active study days, recent history. |
| [ ] Conversation persistence | PARTIAL | AI Tutor conversations persist in SQLite; **Document Q&A messages in `Documents.jsx` are ephemeral React state only**. |
| [x] Saved study materials | COMPLETE | Notes, Summaries, Quizzes, Quiz Attempts, and Flashcard Decks persist in SQLite. |

---

## Database and Persistence Audit

| Item | Status | Evidence / Notes |
| :--- | :---: | :--- |
| [x] SQLite configuration | COMPLETE | `storage/ember.db` (`102400` bytes present on disk; `storage/documents/` currently contains `0` files). |
| [x] Database schema & relationships | COMPLETE | `Conversation -> Message`, `Quiz -> QuizAttempt`, `FlashcardDeck -> Flashcard` with `CASCADE` delete. |
| [x] Conversation persistence | COMPLETE | `conversations` & `messages` tables. |
| [x] User settings persistence | COMPLETE | `storage/ai_settings.json` (206 bytes, gitignored). |
| [x] Document metadata persistence | COMPLETE | `documents` table. |
| [x] Quiz history persistence | COMPLETE | `quizzes` & `quiz_attempts` tables. |
| [x] Notes & summary persistence | COMPLETE | `study_notes` & `study_summaries` tables. |
| [x] Flashcard persistence | COMPLETE | `flashcard_decks` & `flashcards` tables. |
| [x] ChromaDB persistence | COMPLETE | `storage/chroma_db/chroma.sqlite3` + HNSW index segment files present on disk. |
| [x] Data cleanup | COMPLETE | Cascading deletes in SQLite + vector/file cleanup on document deletion. |
| [ ] Database migrations | MISSING | Uses `Base.metadata.create_all()` only; no Alembic. |
| [ ] Multi-user data isolation readiness | MISSING | Zero `users` table or `user_id` scoping in SQLite or ChromaDB metadata. |

**Data surviving restarts:** Conversations, messages, document metadata, notes, summaries, quizzes, quiz attempts, flashcards, AI settings (`storage/ai_settings.json`), uploaded files (`storage/documents/`), and ChromaDB vectors (`storage/chroma_db/`). Ephemeral: Document Q&A chat transcript inside `Documents.jsx`.

---

## Security and Privacy Audit

| Item | Status | Evidence / Notes |
| :--- | :---: | :--- |
| [ ] API keys stored securely | PARTIAL | Stored backend-only in gitignored `storage/ai_settings.json`, masked as `AIza...xxxx` in API responses; however stored in **plaintext JSON** (not OS keychain / encrypted secret store). |
| [x] No exposed secrets in frontend | COMPLETE | Regex scan across `frontend/src/` found only `apiKeyInput` React state variable; no hardcoded secrets. |
| [x] `.gitignore` configuration | COMPLETE | Ignores `.env`, `backend/.env`, `frontend/.env`, `storage/*` (except `.gitkeep`), `*.db`, `*.pdf`, `chroma_db/`. |
| [ ] Environment variables configured correctly | PARTIAL | `.env.example` files present; minor `APP_VERSION` drift (`0.1.0` vs `0.2.0`). |
| [ ] PDF / document upload restrictions | PARTIAL | Extension allowlist + 25 MB limit + UUID-prefixed filenames; lacks MIME/magic-byte check and reads full upload into RAM before size check. |
| [ ] File handling security | PARTIAL | Path traversal avoided via `Path(filename).name` + UUID storage name. |
| [x] API input validation | COMPLETE | Pydantic schemas across all endpoints. |
| [x] CORS configuration | COMPLETE | Restricted to configured `CORS_ORIGINS` (defaults to localhost `5173`). |
| [x] Cloud data transmission consent | COMPLETE | `storage/ai_settings.json` has `allow_cloud_documents: False`; `ProviderManager` enforces HTTP `403 cloud_consent_required`. |
| [x] Local-only execution support | COMPLETE | Works offline with Ollama (`llama3.2:3b` + `all-minilm:latest`). |
| [x] Error messages do not expose secrets | COMPLETE | Keys sent via `x-goog-api-key` header (not URLs) and masked in responses. |
| [x] No publicly exposed Ollama endpoint | COMPLETE | Bound to `127.0.0.1:11434`. |
| [ ] User data separation readiness | MISSING | Single-user shared DB/storage; no authentication, CSRF protection, rate limiting, or server-side security headers (`CSP`, `X-Content-Type-Options`). `GET /api/v1/settings/ai` is unauthenticated (safe on loopback `127.0.0.1`, unsafe if publicly bound). |

---

## Testing Results

- **Backend tests discovered (6 files, 21 tests total):**
  - `tests/test_phase1_api.py` (6 tests)
  - `tests/test_documents_rag.py` (2 tests)
  - `tests/test_phase2_3_adaptive.py` (6 tests)
  - `tests/test_phase5_study_tools.py` (4 tests)
  - `tests/test_phase6_analytics.py` (2 tests)
  - `tests/test_monitoring.py` (1 test)
- **Frontend tests:** **MISSING** (no Vitest/Jest/Playwright).
- **Execution during the read-only audit:** **NOT EXECUTED** — intentionally skipped to preserve strict read-only constraints because `create_app()` lifespan executes `init_db()` (which opens `storage/ember.db`) and `pytest` writes `.pytest_cache`.
- **Last verified session run (prior to the audit):** **21 passed, 0 failed**, 1 warning (ChromaDB `asyncio.iscoroutinefunction` Python 3.16 deprecation).
- **Not verified with live providers:** Automated **Gemini API integration test** (all Gemini tests use invalid/empty key or stubbed paths; live generation/quota behavior not verified).

---

## Web Deployment Readiness

**Readiness Score: ~3.5 / 10 (Local-First App, Not Hosted-Ready)**

| Platform / Aspect | Status | Notes |
| :--- | :---: | :--- |
| Vercel (frontend) | PARTIAL | `npm run build` works and `VITE_API_BASE_URL` is supported in `frontend/src/api/client.js`, but missing `vercel.json` SPA rewrite rules and chunk splitting (`802.64 kB` bundle). |
| Render / Cloud backend | PARTIAL | Needs `Dockerfile` / `Procfile`, production `gunicorn`/`uvicorn` command, structured logging, health/readiness separation, and env-managed secrets instead of `storage/ai_settings.json`. |
| PostgreSQL hosting | PARTIAL | SQLAlchemy ORM avoids raw SQLite SQL in most places, but lacks `psycopg` driver, Alembic migrations, and connection pooling tuning. |
| Persistent file / vector storage | MISSING | Writes directly to local disk `storage/documents/` & `storage/chroma_db/`, which are ephemeral on Render/Vercel unless backed by S3/GCS + managed vector DB. |
| Auth & multi-user isolation | MISSING | No auth, no `user_id` scoping. |
| Local Ollama on hosted web | NOT COMPATIBLE | A cloud-hosted backend cannot reach a student's `127.0.0.1:11434` Ollama instance; would require a local companion agent/desktop build or browser-to-local proxy. |
| Docker configuration | MISSING | No `Dockerfile` or `docker-compose.yml`. |

---

## Future Desktop Readiness

**Readiness Score: ~8.5 / 10 (Very Strong Fit for Tauri)**

- React + Vite static `dist/` build drops cleanly into a Tauri WebView.
- FastAPI binds cleanly on `127.0.0.1:8000` (can be bundled via PyInstaller sidecar).
- Local Ollama (`127.0.0.1:11434`), SQLite (`storage/ember.db`), ChromaDB (`storage/chroma_db/`), and `storage/documents/` already assume single-user local execution.
- Still needed before packaging: `src-tauri/` shell, dynamic free-port handshake, OS app-data directory path override (`%APPDATA%/EMBER`), and OS keyring storage for the Gemini API key.

---

## Universal Student Support

**Status: PARTIAL (Backend prompts are generic; UI examples lean heavily CS/Engineering)**

- Backend system prompts (`tutor_prompts.py`, `rag_prompts.py`, `study_prompts.py`) are **stream-neutral** and work across Engineering, Medicine, Science, Commerce, Arts/Humanities, School Education, and Competitive Exams.
- **CS/Engineering bias spotted in UI placeholders & starter prompts:**
  - `NotesGenerator.jsx`: `"Operating System Deadlocks, Backpropagation, TCP/IP"`
  - `QuizCenter.jsx`: `"Data Structures Trees, Neural Networks, HTTP"`
  - `Flashcards.jsx`: `"SQL Normalization, OSI Model, Derivatives"`
  - `AiTutor.jsx`: CS-heavy starter prompts (`backpropagation`, `process vs thread`, `Big-O`, `SQL vs NoSQL`).
- **Missing:** Student profile / Academic Stream / Education Level / Subject selector and subject-aware prompt injection (e.g., clinical vignettes for Medicine, numerical step checking for Math/Commerce, essay rubric framing for Humanities).

---

## Missing Features

1. User authentication & multi-user isolation (`users` table + `user_id` scoping)
2. Database migrations (Alembic)
3. Structured backend logging & global exception middleware
4. Persistent Document Q&A conversation history in SQLite
5. OCR fallback for scanned image-only PDFs
6. Academic stream / education level / subject-aware prompting
7. Semantic/LLM-assisted grading for short-answer quiz questions
8. UI hookup for existing `Flashcard.is_bookmarked` column
9. Frontend automated tests & CI workflow
10. Deployment/packaging files (`Dockerfile`, `vercel.json`, `src-tauri/`)

---

## Existing Bugs and Technical Risks

1. **Upload buffering before size check** (`backend/app/services/document_service.py`): `await upload.read()` loads arbitrarily large files into memory before comparing against `MAX_UPLOAD_SIZE_MB` (DoS/OOM risk).
2. **Extension-only file validation**: Renamed malicious files bypass `.pdf`/`.pptx`/`.docx` checks until parser failure.
3. **Plaintext API key storage**: `storage/ai_settings.json` stores `gemini_api_key` unencrypted (acceptable only on single-user trusted local devices).
4. **Zero backend logging**: Debugging production failures or slow Ollama/ChromaDB calls will be blind.
5. **Orphaned code & doc drift**: Unused `frontend/src/pages/ModuleRoadmap.jsx`, stale `docs/ARCHITECTURE.md`, `APP_VERSION` mismatch (`0.1.0` vs `0.2.0`), unused `Flashcard.is_bookmarked`.
6. **Large single JS bundle**: `802.64 kB` due to eagerly imported Recharts.
7. **SQLite `init_db()` on every app instantiation**: Causes write-lock/side-effect concerns when testing or scaling horizontally.
8. **ChromaDB telemetry warning**: Minor Python 3.16 deprecation warning in `chromadb`.
9. **Recharts v2 deprecation**: Should plan migration to Recharts v3.
10. **Duplicated Markdown renderer**: Divergence risk between `ChatMessage.jsx` and `MarkdownBlock.jsx`.

---

## Top 10 Recommended Improvements

1. Add **streaming size-checked uploads + magic-byte MIME validation** in `document_service.py`.
2. Add **structured Python logging + global exception handler** in `backend/app/main.py`.
3. Add **code-splitting (`React.lazy`)** for `StudyAnalytics`, `AiSettings`, and `Documents` to drop main bundle under 500 kB.
4. **Persist Document Q&A history** in SQLite so students don't lose cited chats on refresh.
5. **Consolidate `ChatMessage.jsx` and `MarkdownBlock.jsx`** and delete orphaned `ModuleRoadmap.jsx`.
6. Add **Universal Student Onboarding / Subject Selector** (stream, level, neutral starter prompts across Medicine, Commerce, Science, Humanities, Engineering, Competitive Exams).
7. Upgrade **short-answer quiz grading** to optional LLM rubric evaluation with partial credit.
8. Introduce **Alembic migrations** and fix `APP_VERSION`/`ARCHITECTURE.md` drift.
9. Store Gemini keys in **OS keyring** (for desktop) or encrypted env/vault (for hosted web).
10. Add **Vitest + Playwright** smoke tests and a GitHub Actions CI workflow (plus an optional live Gemini verification test).

---

## Suggested Development Roadmap

- **Phase 7A — Hardening & Polish (Local):** Logging, upload streaming/MIME validation, delete `ModuleRoadmap.jsx`, unify Markdown renderer, update `ARCHITECTURE.md`/`.env.example`, code-split Recharts, persist Document Q&A history, verify live Gemini call.
- **Phase 7B — Universal Student UX:** Stream/subject/education-level selector, diverse starter prompts, optional LLM rubric grading for short answers, wire flashcard bookmarks.
- **Phase 8 — Packaging Decision:**
  - *Desktop track (recommended first):* **Tauri + PyInstaller FastAPI sidecar + OS keyring + `%APPDATA%` storage** — preserves zero-cost local Ollama privacy.
  - *Hosted Web track:* Auth (JWT/OAuth), PostgreSQL + Alembic, S3 document storage, managed vector DB, Docker + Render + Vercel (cloud-provider-only unless paired with local companion).

---

## Final Project Assessment

EMBER is a **well-architected, genuinely functional, privacy-first local AI study platform (~85% complete as an academic local MVP)**. Every core capability requested—adaptive Ollama/Gemini switching, live hardware/process monitoring, genuine multi-format RAG with citations and cloud consent, study generation tools, and real SQLite-backed analytics—is truly implemented and cleanly separated. Addressing the security hardening items (logging, upload streaming/MIME checks, key storage), minor cleanup (`ModuleRoadmap.jsx`, duplicated Markdown, stale docs), and universal student UX will turn EMBER into a standout Phase 7 final submission and an ideal foundation for Tauri desktop packaging.
