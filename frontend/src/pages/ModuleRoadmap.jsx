import { Link } from "react-router-dom";
import { ArrowLeft, MessageSquare, Clock } from "lucide-react";

const MODULE_INFO = {
  settings: {
    phase: "Phase 2 — Hardware Intelligence",
    title: "AI Settings & Hardware Detection",
    description:
      "Will detect CPU, RAM, NVIDIA GPU/VRAM via psutil and GPU monitoring libraries, recommend quantized local models tailored to your machine, and manage privacy preferences.",
    items: [
      "Local hardware detection through FastAPI backend",
      "Model sizing guidance for 6 GB VRAM laptop GPUs",
      "Provider mode & Gemini API key configuration (Phase 3)",
      "Explicit consent toggle before cloud document processing",
    ],
  },
  documents: {
    phase: "Phase 4 — RAG & PDF Intelligence",
    title: "My Documents (PDF Intelligence)",
    description:
      "Will implement genuine Retrieval-Augmented Generation using PyMuPDF, chunking, embeddings, ChromaDB vector storage, and multi-document Q&A with exact page citations.",
    items: [
      "Safe PDF upload validation and local storage",
      "PyMuPDF text extraction with page numbers",
      "Chunking, embeddings (Hugging Face / local all-minilm or nomic-embed-text)",
      "Semantic retrieval with ChromaDB and grounded citations",
    ],
  },
  notes: {
    phase: "Phase 5 — Study Tools",
    title: "Smart Notes Generator",
    description:
      "Will generate structured academic notes including definitions, concepts, examples, trade-offs, exam questions, and quick revision sheets.",
    items: ["Short and detailed modes", "Difficulty calibration", "Document-grounded generation"],
  },
  summarizer: {
    phase: "Phase 5 — Study Tools",
    title: "Smart Summarizer",
    description:
      "Will produce chapter summaries, detailed breakdowns, quick revision summaries, key takeaways, and definitions.",
    items: ["Topic-wise breakdowns", "Concise revision cards", "Source citation support"],
  },
  quizzes: {
    phase: "Phase 5 — Study Tools",
    title: "Quiz Center",
    description:
      "Will generate validated JSON quizzes (MCQ, True/False, Short Answer) with automatic evaluation, explanations, and score persistence.",
    items: ["Configurable difficulty & question count", "Schema-validated JSON outputs", "Automatic grading"],
  },
  flashcards: {
    phase: "Phase 5 — Study Tools",
    title: "Interactive Flashcards",
    description:
      "Will provide flip cards, topic organization, navigation, and Known / Needs-Revision progress states.",
    items: ["Smooth flip interaction", "Revision status tracking", "Topic decks"],
  },
  analytics: {
    phase: "Phase 6 — Personalization",
    title: "Study Analytics",
    description:
      "Will visualize quiz performance, completed sessions, study activity, and weak-topic identification using Recharts.",
    items: ["Performance trends", "Weak-topic detection", "Persistent SQLite history"],
  },
};

export default function ModuleRoadmap({ moduleKey }) {
  const info = MODULE_INFO[moduleKey] || MODULE_INFO.settings;

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="ember-card rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center gap-2 text-xs font-medium" style={{ color: "var(--accent-amber)" }}>
          <Clock size={14} />
          <span>{info.phase}</span>
        </div>

        <div className="space-y-2">
          <h2 className="text-2xl font-semibold tracking-tight" style={{ color: "var(--text-primary)" }}>
            {info.title}
          </h2>
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            {info.description}
          </p>
        </div>

        <div
          className="rounded-lg p-4 space-y-2"
          style={{
            backgroundColor: "var(--bg-primary)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
            Planned Capabilities
          </p>
          <ul className="space-y-1.5 text-sm" style={{ color: "var(--text-secondary)" }}>
            {info.items.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <span
                  className="mt-2 h-1.5 w-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: "var(--accent-amber)" }}
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs" style={{ color: "var(--text-muted)" }}>
          To keep Phase 1 focused and verified, this module is intentionally gated until its
          scheduled phase begins. No placeholder controls or simulated data are shown.
        </p>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Link
            to="/tutor"
            className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm ember-btn-primary"
          >
            <MessageSquare size={15} />
            Go to AI Tutor
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium ember-btn-secondary"
          >
            <ArrowLeft size={15} />
            Back to Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
