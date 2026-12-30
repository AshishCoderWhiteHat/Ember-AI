import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Copy, Loader2, Sparkles, Trash2 } from "lucide-react";
import { emberApi, extractApiError } from "../api/client";
import { useSystem } from "../context/SystemContext";
import DocumentScopePicker from "../components/DocumentScopePicker";
import MarkdownBlock from "../components/MarkdownBlock";
import ModelPickerBar from "../components/ModelPickerBar";
import Toast from "../components/Toast";

const SUMMARY_STYLES = [
  { id: "chapter", label: "Chapter Summary" },
  { id: "detailed", label: "Detailed Summary" },
  { id: "short_revision", label: "Short Revision" },
  { id: "takeaways", label: "Important Takeaways" },
  { id: "definitions", label: "Key Definitions" },
  { id: "topic_breakdown", label: "Topic-wise Breakdown" },
];

export default function Summarizer() {
  const { activeProvider, selectedModel } = useSystem();

  const [summaries, setSummaries] = useState([]);
  const [activeSummary, setActiveSummary] = useState(null);
  const [topic, setTopic] = useState("");
  const [sourceText, setSourceText] = useState("");
  const [style, setStyle] = useState("chapter");
  const [selectedDocIds, setSelectedDocIds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [toast, setToast] = useState(null);

  const loadSummaries = useCallback(async () => {
    setLoading(true);
    try {
      const data = await emberApi.getSummaries();
      setSummaries(data);
      setActiveSummary((prev) => (prev ? data.find((s) => s.id === prev.id) || data[0] || null : data[0] || null));
    } catch (err) {
      setErrorMsg(extractApiError(err, "Failed to load saved summaries."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSummaries();
  }, [loadSummaries]);

  const canSubmit =
    !generating && (Boolean(topic.trim()) || Boolean(sourceText.trim()) || selectedDocIds.length > 0);

  const handleGenerate = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    setGenerating(true);
    setErrorMsg(null);
    try {
      const created = await emberApi.generateSummary({
        topic: topic.trim() || null,
        source_text: sourceText.trim() || null,
        style,
        document_ids: selectedDocIds.length ? selectedDocIds : null,
        provider: activeProvider || null,
        model: selectedModel || null,
      });
      setSummaries((prev) => [created, ...prev]);
      setActiveSummary(created);
      setTopic("");
      setSourceText("");
      setToast({ type: "success", message: "Summary generated and saved." });
    } catch (err) {
      const msg = extractApiError(err, "Failed to generate summary.");
      setErrorMsg(msg);
      setToast({ type: "error", message: msg });
    } finally {
      setGenerating(false);
    }
  };

  const handleDelete = async (e, id) => {
    e.stopPropagation();
    try {
      await emberApi.deleteSummary(id);
      setSummaries((prev) => {
        const next = prev.filter((s) => s.id !== id);
        if (activeSummary?.id === id) setActiveSummary(next[0] || null);
        return next;
      });
      setToast({ type: "success", message: "Summary deleted." });
    } catch (err) {
      setToast({ type: "error", message: extractApiError(err, "Could not delete summary.") });
    }
  };

  const handleCopy = async () => {
    if (!activeSummary) return;
    try {
      await navigator.clipboard.writeText(activeSummary.content_markdown);
      setToast({ type: "success", message: "Copied summary to clipboard." });
    } catch {
      setToast({ type: "error", message: "Clipboard copy unavailable." });
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8 space-y-6">
      <form onSubmit={handleGenerate} className="ember-card rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>
              Smart Summarizer
            </h2>
            <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
              Paste lecture text, enter a topic, or select uploaded PDFs/PPTXs to generate structured summaries.
            </p>
          </div>
          <ModelPickerBar disabled={generating} />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Title or topic focus (optional if pasting text or picking files)..."
            className="md:col-span-6 rounded-lg px-3.5 py-2.5 text-sm ember-input"
          />

          <select
            value={style}
            onChange={(e) => setStyle(e.target.value)}
            className="md:col-span-3 rounded-lg px-3 py-2.5 text-xs ember-input"
            aria-label="Summary style"
          >
            {SUMMARY_STYLES.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          <button
            type="submit"
            disabled={!canSubmit}
            className="md:col-span-3 inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm ember-btn-primary"
          >
            {generating ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
            {generating ? "Summarizing..." : "Summarize"}
          </button>
        </div>

        <textarea
          rows={4}
          value={sourceText}
          onChange={(e) => setSourceText(e.target.value)}
          placeholder="Paste text, notes, or a chapter excerpt here (optional if you select uploaded documents below)..."
          className="w-full rounded-lg px-3.5 py-2.5 text-sm ember-input resize-y"
        />

        <DocumentScopePicker
          selectedIds={selectedDocIds}
          onChange={setSelectedDocIds}
          label="Or summarize uploaded documents"
        />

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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <aside className="lg:col-span-4 ember-card rounded-xl p-4 space-y-2 h-fit">
          <h3 className="text-xs font-semibold uppercase tracking-wider px-1" style={{ color: "var(--text-muted)" }}>
            Saved Summaries ({summaries.length})
          </h3>
          {loading ? (
            <p className="text-xs py-6 text-center" style={{ color: "var(--text-muted)" }}>
              Loading summaries...
            </p>
          ) : summaries.length === 0 ? (
            <p className="text-xs py-6 px-2 text-center" style={{ color: "var(--text-muted)" }}>
              Generated summaries will appear here.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-[540px] overflow-y-auto pr-1">
              {summaries.map((item) => {
                const active = activeSummary?.id === item.id;
                return (
                  <div
                    key={item.id}
                    onClick={() => setActiveSummary(item)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === "Enter" && setActiveSummary(item)}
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
                        {item.title}
                      </div>
                      <div className="mt-1 text-[10px]" style={{ color: "var(--text-muted)" }}>
                        {SUMMARY_STYLES.find((s) => s.id === item.style)?.label || item.style} · {item.model}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => handleDelete(e, item.id)}
                      className="opacity-60 lg:opacity-0 lg:group-hover:opacity-100 p-1 rounded shrink-0"
                      style={{ color: "var(--text-muted)" }}
                      aria-label="Delete summary"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </aside>

        <section className="lg:col-span-8 ember-card rounded-xl p-5 sm:p-6 min-h-[340px]">
          {activeSummary ? (
            <div className="space-y-4">
              <div
                className="flex flex-wrap items-start justify-between gap-3 pb-3"
                style={{ borderBottom: "1px solid var(--border-subtle)" }}
              >
                <div>
                  <h3 className="text-lg font-semibold" style={{ color: "var(--text-primary)" }}>
                    {activeSummary.title}
                  </h3>
                  <div className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
                    {SUMMARY_STYLES.find((s) => s.id === activeSummary.style)?.label || activeSummary.style} ·{" "}
                    {activeSummary.source_label} · {activeSummary.provider} / {activeSummary.model}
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
              <MarkdownBlock content={activeSummary.content_markdown} />
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center py-16 text-center space-y-2">
              <Sparkles size={24} style={{ color: "var(--text-muted)" }} />
              <p className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                No summary selected yet
              </p>
              <p className="text-xs max-w-sm" style={{ color: "var(--text-secondary)" }}>
                Paste material or select uploaded documents above to produce a crisp, structured summary.
              </p>
            </div>
          )}
        </section>
      </div>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
