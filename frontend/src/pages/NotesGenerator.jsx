import { useCallback, useEffect, useState } from "react";
import { AlertCircle, BookOpen, Copy, Loader2, Sparkles, Trash2 } from "lucide-react";
import { emberApi, extractApiError } from "../api/client";
import { useSystem } from "../context/SystemContext";
import DocumentScopePicker from "../components/DocumentScopePicker";
import MarkdownBlock from "../components/MarkdownBlock";
import ModelPickerBar from "../components/ModelPickerBar";
import Toast from "../components/Toast";

export default function NotesGenerator() {
  const { activeProvider, selectedModel } = useSystem();

  const [notes, setNotes] = useState([]);
  const [activeNote, setActiveNote] = useState(null);
  const [topic, setTopic] = useState("");
  const [length, setLength] = useState("detailed");
  const [difficulty, setDifficulty] = useState("intermediate");
  const [selectedDocIds, setSelectedDocIds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [toast, setToast] = useState(null);

  const loadNotes = useCallback(async () => {
    setLoading(true);
    try {
      const data = await emberApi.getNotes();
      setNotes(data);
      setActiveNote((prev) => (prev ? data.find((n) => n.id === prev.id) || data[0] || null : data[0] || null));
    } catch (err) {
      setErrorMsg(extractApiError(err, "Failed to load saved notes."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNotes();
  }, [loadNotes]);

  const handleGenerate = async (e) => {
    e.preventDefault();
    if (!topic.trim() || generating) return;
    setGenerating(true);
    setErrorMsg(null);
    try {
      const created = await emberApi.generateNote({
        topic: topic.trim(),
        length,
        difficulty,
        document_ids: selectedDocIds.length ? selectedDocIds : null,
        provider: activeProvider || null,
        model: selectedModel || null,
      });
      setNotes((prev) => [created, ...prev]);
      setActiveNote(created);
      setTopic("");
      setToast({ type: "success", message: `Generated study notes for "${created.title}".` });
    } catch (err) {
      const msg = extractApiError(err, "Failed to generate notes.");
      setErrorMsg(msg);
      setToast({ type: "error", message: msg });
    } finally {
      setGenerating(false);
    }
  };

  const handleDelete = async (e, id) => {
    e.stopPropagation();
    try {
      await emberApi.deleteNote(id);
      setNotes((prev) => {
        const next = prev.filter((n) => n.id !== id);
        if (activeNote?.id === id) setActiveNote(next[0] || null);
        return next;
      });
      setToast({ type: "success", message: "Note deleted." });
    } catch (err) {
      setToast({ type: "error", message: extractApiError(err, "Could not delete note.") });
    }
  };

  const handleCopy = async () => {
    if (!activeNote) return;
    try {
      await navigator.clipboard.writeText(activeNote.content_markdown);
      setToast({ type: "success", message: "Copied Markdown notes to clipboard." });
    } catch {
      setToast({ type: "error", message: "Clipboard copy unavailable." });
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8 space-y-6">
      {/* Generator Card */}
      <form onSubmit={handleGenerate} className="ember-card rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>
              Smart Notes Generator
            </h2>
            <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
              Creates structured academic notes with definitions, examples, pros/cons, exam questions, and quick revision.
            </p>
          </div>
          <ModelPickerBar disabled={generating} />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Enter a topic (e.g., Operating System Deadlocks, Backpropagation, TCP/IP)..."
            className="md:col-span-6 rounded-lg px-3.5 py-2.5 text-sm ember-input"
          />

          <select
            value={length}
            onChange={(e) => setLength(e.target.value)}
            className="md:col-span-2 rounded-lg px-3 py-2.5 text-xs ember-input"
            aria-label="Note length"
          >
            <option value="short">Short Notes</option>
            <option value="detailed">Detailed Notes</option>
          </select>

          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value)}
            className="md:col-span-2 rounded-lg px-3 py-2.5 text-xs ember-input"
            aria-label="Difficulty level"
          >
            <option value="beginner">Beginner</option>
            <option value="intermediate">Intermediate</option>
            <option value="advanced">Advanced</option>
          </select>

          <button
            type="submit"
            disabled={!topic.trim() || generating}
            className="md:col-span-2 inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm ember-btn-primary"
          >
            {generating ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
            {generating ? "Generating..." : "Generate"}
          </button>
        </div>

        <DocumentScopePicker selectedIds={selectedDocIds} onChange={setSelectedDocIds} />

        {errorMsg && (
          <div
            className="flex items-start gap-2 rounded-lg px-3.5 py-2.5 text-xs"
            style={{
              backgroundColor: "var(--status-err-bg)",
              border: "1px solid rgba(239, 68, 68, 0.28)",
              color: "var(--text-primary)",
            }}
          >
            <AlertCircle size={15} className="shrink-0 mt-0.5" style={{ color: "var(--status-err)" }} />
            <span>{errorMsg}</span>
          </div>
        )}
      </form>

      {/* Split View: Saved Notes + Viewer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <aside className="lg:col-span-4 ember-card rounded-xl p-4 space-y-2 h-fit">
          <h3 className="text-xs font-semibold uppercase tracking-wider px-1" style={{ color: "var(--text-muted)" }}>
            Saved Notes ({notes.length})
          </h3>
          {loading ? (
            <p className="text-xs py-6 text-center" style={{ color: "var(--text-muted)" }}>
              Loading notes...
            </p>
          ) : notes.length === 0 ? (
            <p className="text-xs py-6 px-2 text-center" style={{ color: "var(--text-muted)" }}>
              Generated study notes will be saved here locally.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-[540px] overflow-y-auto pr-1">
              {notes.map((note) => {
                const active = activeNote?.id === note.id;
                return (
                  <div
                    key={note.id}
                    onClick={() => setActiveNote(note)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === "Enter" && setActiveNote(note)}
                    className="group flex items-start justify-between gap-2 rounded-lg p-3 cursor-pointer transition-colors"
                    style={{
                      backgroundColor: active ? "var(--accent-soft)" : "var(--bg-primary)",
                      border: `1px solid ${active ? "var(--accent-border)" : "var(--border-subtle)"}`,
                    }}
                  >
                    <div className="min-w-0">
                      <div
                        className="text-xs font-semibold truncate"
                        style={{ color: active ? "var(--accent-amber)" : "var(--text-primary)" }}
                      >
                        {note.title}
                      </div>
                      <div className="mt-1 text-[10px] capitalize" style={{ color: "var(--text-muted)" }}>
                        {note.length} · {note.difficulty} · {note.model}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => handleDelete(e, note.id)}
                      className="opacity-60 lg:opacity-0 lg:group-hover:opacity-100 p-1 rounded shrink-0"
                      style={{ color: "var(--text-muted)" }}
                      aria-label="Delete note"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </aside>

        <section className="lg:col-span-8 ember-card rounded-xl p-5 sm:p-6 min-h-[360px]">
          {activeNote ? (
            <div className="space-y-4">
              <div
                className="flex flex-wrap items-start justify-between gap-3 pb-3"
                style={{ borderBottom: "1px solid var(--border-subtle)" }}
              >
                <div>
                  <h3 className="text-lg font-semibold" style={{ color: "var(--text-primary)" }}>
                    {activeNote.title}
                  </h3>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs" style={{ color: "var(--text-muted)" }}>
                    <span className="capitalize">{activeNote.length}</span>
                    <span>•</span>
                    <span className="capitalize">{activeNote.difficulty}</span>
                    <span>•</span>
                    <span>
                      {activeNote.provider} / {activeNote.model}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ember-btn-secondary"
                >
                  <Copy size={13} />
                  Copy
                </button>
              </div>
              <MarkdownBlock content={activeNote.content_markdown} />
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center py-16 text-center space-y-2">
              <BookOpen size={24} style={{ color: "var(--text-muted)" }} />
              <p className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                No notes selected yet
              </p>
              <p className="text-xs max-w-sm" style={{ color: "var(--text-secondary)" }}>
                Enter a topic above (and optionally select uploaded documents) to generate structured exam-ready notes.
              </p>
            </div>
          )}
        </section>
      </div>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
