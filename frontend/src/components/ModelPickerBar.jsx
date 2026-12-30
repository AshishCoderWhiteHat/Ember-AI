import { useSystem } from "../context/SystemContext";

/**
 * Compact, reusable Provider + Model selector shared across all AI pages
 * (AI Tutor, My Documents, Notes Generator, Summarizer, Quiz Center, Flashcards).
 * Lets users switch freely between Ollama, Gemini, Groq, and OpenRouter per page.
 */
export default function ModelPickerBar({ disabled = false, showLabels = true }) {
  const {
    providerOptions,
    selectedProvider,
    setSelectedProvider,
    availableActiveModels,
    selectedModel,
    setSelectedModel,
    loading,
  } = useSystem();

  const currentOpt = providerOptions.find((o) => o.id === selectedProvider);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-1.5 text-xs" style={{ color: "var(--text-secondary)" }}>
        {showLabels && <span className="hidden sm:inline">Provider</span>}
        <select
          value={selectedProvider}
          onChange={(e) => setSelectedProvider(e.target.value)}
          disabled={loading || disabled}
          className="rounded-lg px-2.5 py-1.5 text-xs ember-input"
          aria-label="Select AI provider"
        >
          {providerOptions.map((opt) => (
            <option key={opt.id} value={opt.id} disabled={!opt.available}>
              {opt.label}
              {!opt.available
                ? opt.configured
                  ? " (offline)"
                  : " (no key)"
                : ""}
            </option>
          ))}
        </select>
      </label>

      <label className="flex items-center gap-1.5 text-xs" style={{ color: "var(--text-secondary)" }}>
        {showLabels && <span className="hidden sm:inline">Model</span>}
        <select
          value={selectedModel}
          onChange={(e) => setSelectedModel(e.target.value)}
          disabled={loading || disabled || availableActiveModels.length === 0}
          className="rounded-lg px-2.5 py-1.5 text-xs ember-input min-w-[150px] max-w-[230px]"
          aria-label="Select AI model"
          title={selectedModel || "No model selected"}
        >
          {availableActiveModels.length === 0 ? (
            <option value="">
              {currentOpt?.configured ? "No models available" : "Add key in AI Settings"}
            </option>
          ) : (
            availableActiveModels.map((m) => (
              <option key={m.name} value={m.name}>
                {m.label && m.label !== m.name ? `${m.label}` : m.name}
              </option>
            ))
          )}
        </select>
      </label>
    </div>
  );
}
