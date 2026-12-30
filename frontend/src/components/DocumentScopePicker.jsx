import { useEffect, useState } from "react";
import { FileText } from "lucide-react";
import { emberApi } from "../api/client";

/**
 * Optional multi-select document picker shared across Notes, Summarizer, Quizzes, and Flashcards.
 */
export default function DocumentScopePicker({ selectedIds, onChange, label = "Ground in uploaded documents (optional)" }) {
  const [docs, setDocs] = useState([]);

  useEffect(() => {
    emberApi
      .getDocuments()
      .then(setDocs)
      .catch(() => setDocs([]));
  }, []);

  if (docs.length === 0) return null;

  const toggle = (id) => {
    onChange(
      selectedIds.includes(id)
        ? selectedIds.filter((item) => item !== id)
        : [...selectedIds, id]
    );
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="inline-flex items-center gap-1.5" style={{ color: "var(--text-secondary)" }}>
          <FileText size={13} style={{ color: "var(--accent-amber)" }} />
          {label}
        </span>
        {selectedIds.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="text-[11px] font-medium"
            style={{ color: "var(--accent-amber)" }}
          >
            Clear ({selectedIds.length})
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {docs.map((doc) => {
          const active = selectedIds.includes(doc.id);
          return (
            <button
              key={doc.id}
              type="button"
              onClick={() => toggle(doc.id)}
              className="rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors truncate max-w-[210px]"
              style={{
                backgroundColor: active ? "var(--accent-soft)" : "var(--bg-primary)",
                border: `1px solid ${active ? "var(--accent-border)" : "var(--border-subtle)"}`,
                color: active ? "var(--accent-amber)" : "var(--text-secondary)",
              }}
              title={doc.filename}
            >
              {doc.filename}
            </button>
          );
        })}
      </div>
    </div>
  );
}
