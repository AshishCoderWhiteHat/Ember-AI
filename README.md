# EMBER

> **Learn Smarter. Think Deeper. Go Further.**

EMBER is an adaptive, multi-provider Generative AI study assistant designed to work smoothly across different hardware configurations—running local models through **Ollama** on capable machines and optionally supporting **Google Gemini API** (Phase 3) for cloud execution.

**Current Status:** **Phases 1–6 Complete** (all 9 EMBER modules implemented and verified locally).

---

## Features Implemented

- **EMBER Design System**: Minimal dark-charcoal UI (`#111214`, `#191B1F`, `#202329`) with restrained warm amber accents (`#F59E0B`, `#EA8A36`), `Inter` typography, minimal flame/spark logo, collapsible sidebar, and dark/light theme toggle.
- **Dashboard**: Live FastAPI backend health, SQLite status, live Ollama status, installed chat and embedding models, live conversation & document metrics, and recent chats.
- **AI Study Tutor**:
  - Real streaming responses via FastAPI SSE through either **local Ollama** or **cloud Google Gemini**.
  - Dynamic model selector synced to the active provider.
  - 7 prompt-engineered study modes: *Standard, Beginner, Intermediate, Advanced, Step-by-Step, ELI5, Examples & Analogies*.
  - Persistent SQLite conversation history (`storage/ember.db`), New Chat, Delete Chat, and Stop Generation.
- **AI Settings & Hardware Intelligence (Phase 2)**:
  - Live backend detection of OS, CPU, RAM (`psutil`), and NVIDIA GPU/VRAM (`nvidia-smi` when available, graceful CPU-only fallback).
  - Hardware-aware model recommendations and fit indicators (`Fits comfortably`, `Tight fit`, `Exceeds VRAM`) with manual `ollama pull` commands (never auto-downloads large models).
- **Multi-Provider AI & Privacy Controls (Phase 3)**:
  - `ProviderManager` supporting `Auto (Local First)`, `Local Only (Ollama)`, and `Cloud (Google Gemini)`.
  - Secure backend-only Gemini API key storage (`storage/ai_settings.json`, gitignored) with masked display, live connection testing, dynamic model listing, and clear 401/403/429/network error handling.
  - Explicit **Allow cloud document processing** consent toggle (**OFF by default**) so uploaded document excerpts are never silently sent to cloud AI.
- **My Documents (Document Intelligence / RAG)**:
  - Upload **PDF, PPTX (PowerPoint slides + speaker notes), DOCX, TXT, and MD** files (up to 25 MB).
  - Real local extraction (PyMuPDF, python-pptx, python-docx), boundary-aware overlapping chunking, local Ollama embeddings (`all-minilm:latest` or `nomic-embed-text`), and persistent **ChromaDB** vector storage (`storage/chroma_db/`).
  - Multi-document or single-document filtering via checkboxes.
  - Streaming grounded Q&A with expandable **Source Citations** showing exact filename, `Page X` / `Slide Y` / `Section Z`, relevance %, and excerpts.
  - Honest abstention when uploaded documents do not contain the answer.
- **Modular Backend Architecture**: `BaseAIProvider` interface ready for Phase 3 multi-provider integration (`GeminiProvider` + `ProviderManager`), plus scaffolded `hardware/` (Phase 2) package.
- **Planned Modules Roadmap**: Phases 2–6 routes are clearly labeled with zero fake data or non-functional controls.

---

## Project Structure

```text
EMBER AI/
├── frontend/                  # React + Vite + Tailwind CSS v4
│   ├── src/
│   │   ├── api/               # Axios client + SSE streaming helper
│   │   ├── components/        # Layout, Sidebar, Header, EmberLogo, ChatMessage, Toast
│   │   ├── context/           # SystemContext (live health/models), ThemeContext
│   │   └── pages/             # Dashboard, AiTutor, ModuleRoadmap
├── backend/                   # Python + FastAPI + SQLAlchemy
│   ├── app/
│   │   ├── ai/                # base_provider.py, ollama_provider.py
│   │   ├── api/               # health.py, ollama.py, chat.py, router.py
│   │   ├── core/              # config.py (Pydantic settings)
│   │   ├── database/          # session.py (SQLite engine & init)
│   │   ├── hardware/          # Scaffolded for Phase 2
│   │   ├── models/            # Conversation & Message ORM models
│   │   ├── prompts/           # tutor_prompts.py (academic study modes)
│   │   ├── rag/               # Scaffolded for Phase 4
│   │   ├── schemas/           # Pydantic request/response schemas
│   │   └── services/          # chat_service.py
│   ├── .env.example
│   └── requirements.txt
├── storage/                   # Local SQLite database (ember.db, gitignored)
├── tests/                     # Pytest integration tests
├── docs/
│   └── ARCHITECTURE.md
└── README.md
```

---

## Prerequisites

- **Windows 11** (or macOS/Linux)
- **Python 3.11+** (tested on Python 3.14.4)
- **Node.js 20+** and **npm** (tested on Node v25.9.0, npm 11.12.1)
- **Ollama** installed and running locally (`http://127.0.0.1:11434`)
- At least one compact local chat model pulled in Ollama (recommended for 6 GB VRAM laptops):

```powershell
ollama pull llama3.2:3b
```

---

## Setup Instructions (Windows PowerShell)

### 1. Backend Setup

```powershell
cd "d:\EMBER AI\backend"
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env -ErrorAction SilentlyContinue
```

### 2. Frontend Setup

```powershell
cd "d:\EMBER AI\frontend"
npm install
```

---

## Running EMBER Locally

Open two PowerShell terminals:

### Terminal 1 — FastAPI Backend

```powershell
cd "d:\EMBER AI\backend"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

- API root: `http://127.0.0.1:8000/`
- Health check: `http://127.0.0.1:8000/api/v1/health`
- Interactive OpenAPI docs: `http://127.0.0.1:8000/docs`

### Terminal 2 — React + Vite Frontend

```powershell
cd "d:\EMBER AI\frontend"
npm run dev
```

- Open `http://127.0.0.1:5173` in your browser.
- Vite proxies `/api/*` requests directly to `http://127.0.0.1:8000`.

---

## Running Tests

```powershell
cd "d:\EMBER AI"
.\backend\.venv\Scripts\pytest.exe tests\test_phase1_api.py -v
```

Build check for the frontend:

```powershell
cd "d:\EMBER AI\frontend"
npm run build
```

---

## Development Roadmap

- **Phase 1 — Foundation** *(Done)*: React/Vite/Tailwind, FastAPI, SQLite, live Ollama integration, streaming AI Study Tutor.
- **Phase 2 — Hardware Intelligence** *(Done)*: `psutil` + NVIDIA GPU/VRAM detection, model sizing recommendations, AI Settings page, Live Resource Monitoring (3s polling).
- **Phase 3 — Multi-Provider AI** *(Done)*: Google Gemini integration, `ProviderManager`, automatic/manual selection, consent-gated cloud document processing.
- **Phase 4 — RAG & PDF Intelligence** *(Done)*: PyMuPDF/PPTX/DOCX/TXT/MD extraction, chunking, local Ollama embeddings, ChromaDB vector search, exact page/slide citations.
- **Phase 5 — Study Tools** *(Done)*: Smart Notes Generator, Summarizer, JSON-validated Quiz Center, interactive Flashcards.
- **Phase 6 — Personalization & Analytics** *(Done)*: Recharts quiz performance trend, 14-day study activity chart, weak-topic detection, flashcard mastery, cross-module history.
- **Phase 7 — Testing & Finalization**: End-to-end polish, documentation, and final QA.
