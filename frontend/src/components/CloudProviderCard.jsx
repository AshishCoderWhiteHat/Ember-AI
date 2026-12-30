import { useState } from "react";
import { KeyRound, Loader2, Trash2 } from "lucide-react";
import StatusBadge from "./StatusBadge";

/**
 * Reusable configuration card for free-tier cloud LLM providers (Gemini, Groq, OpenRouter).
 */
export default function CloudProviderCard({
  title,
  subtitle,
  keyPlaceholder,
  helperNote,
  configured,
  available,
  keyMasked,
  errorText,
  models,
  selectedModel,
  saving,
  onSaveKey,
  onClearKey,
  onTestKey,
  onChangeModel,
}) {
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);

  const handleSave = async (e) => {
    e.preventDefault();
    const trimmed = apiKeyInput.trim();
    if (!trimmed) return;
    await onSaveKey(trimmed);
    setApiKeyInput("");
    setTestResult(null);
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await onTestKey(apiKeyInput.trim() || null);
      setTestResult(res);
    } catch (err) {
      setTestResult({ ok: false, message: err?.message || "Connection test failed." });
    } finally {
      setTesting(false);
    }
  };

  const handleClear = async () => {
    await onClearKey();
    setTestResult(null);
  };

  return (
    <section className="ember-card rounded-xl p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
            {title}
          </h3>
          <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
            {subtitle}
          </p>
        </div>
        <StatusBadge
          tone={available ? "ok" : configured ? "err" : "neutral"}
          label={available ? "Connected" : configured ? "Check Key" : "Not Set"}
        />
      </div>

      <form onSubmit={handleSave} className="space-y-3">
        <div className="space-y-1.5">
          <label
            className="flex items-center justify-between text-xs"
            style={{ color: "var(--text-secondary)" }}
          >
            <span className="inline-flex items-center gap-1.5">
              <KeyRound size={13} /> API Key
            </span>
            {keyMasked && (
              <span className="font-mono text-[11px]" style={{ color: "var(--text-muted)" }}>
                Saved: {keyMasked}
              </span>
            )}
          </label>
          <input
            type="password"
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
            placeholder={
              configured ? "Enter a new key to replace the saved key..." : keyPlaceholder
            }
            autoComplete="off"
            className="w-full rounded-lg px-3 py-2 text-xs ember-input"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={!apiKeyInput.trim() || saving}
            className="rounded-lg px-3.5 py-2 text-xs ember-btn-primary"
          >
            Save Key
          </button>
          <button
            type="button"
            onClick={handleTest}
            disabled={testing || (!apiKeyInput.trim() && !configured)}
            className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium ember-btn-secondary"
          >
            {testing && <Loader2 size={13} className="animate-spin" />}
            Test Connection
          </button>
          {configured && (
            <button
              type="button"
              onClick={handleClear}
              disabled={saving}
              className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-xs ember-btn-secondary"
              style={{ color: "var(--status-err)" }}
            >
              <Trash2 size={13} />
              Clear
            </button>
          )}
        </div>
      </form>

      {testResult && (
        <div
          className="rounded-lg px-3 py-2 text-xs"
          style={{
            backgroundColor: testResult.ok ? "var(--status-ok-bg)" : "var(--status-err-bg)",
            color: "var(--text-primary)",
            border: `1px solid ${
              testResult.ok ? "rgba(34, 197, 94, 0.26)" : "rgba(239, 68, 68, 0.28)"
            }`,
          }}
        >
          {testResult.message}
        </div>
      )}

      {models?.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <label className="text-xs block" style={{ color: "var(--text-secondary)" }}>
            Default Model
          </label>
          <select
            value={selectedModel}
            onChange={(e) => onChangeModel(e.target.value)}
            disabled={saving}
            className="w-full rounded-lg px-3 py-2 text-xs ember-input"
          >
            {models.map((m) => (
              <option key={m.name} value={m.name}>
                {m.display_name && m.display_name !== m.name
                  ? `${m.display_name} (${m.name})`
                  : m.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {configured && errorText && !testResult && (
        <p className="text-xs" style={{ color: "var(--status-err)" }}>
          {errorText}
        </p>
      )}

      {helperNote && (
        <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
          {helperNote}
        </p>
      )}
    </section>
  );
}
