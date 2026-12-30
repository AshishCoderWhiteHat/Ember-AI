import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Cpu,
  HardDrive,
  KeyRound,
  Loader2,
  Monitor,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { emberApi, extractApiError } from "../api/client";
import { PROVIDER_LABELS, useSystem } from "../context/SystemContext";
import CloudProviderCard from "../components/CloudProviderCard";
import LiveResourceMonitoring from "../components/LiveResourceMonitoring";
import StatusBadge from "../components/StatusBadge";
import Toast from "../components/Toast";

function formatBytes(bytes) {
  if (!bytes || Number.isNaN(bytes)) return "—";
  const gb = bytes / 1024 ** 3;
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  return `${(bytes / 1024 ** 2).toFixed(0)} MB`;
}

function fitBadge(fit) {
  if (fit === "fits_comfortably") return { tone: "ok", label: "Fits comfortably" };
  if (fit === "tight_fit") return { tone: "warn", label: "Tight fit" };
  return { tone: "err", label: "Exceeds VRAM" };
}

function UsageBar({ percent, tone = "amber" }) {
  const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
  const color =
    tone === "err"
      ? "var(--status-err)"
      : tone === "ok"
      ? "var(--status-ok)"
      : "var(--accent-amber)";
  return (
    <div
      className="h-2 w-full rounded-full overflow-hidden"
      style={{ backgroundColor: "var(--bg-secondary)" }}
    >
      <div
        className="h-full rounded-full transition-all duration-300"
        style={{ width: `${clamped}%`, backgroundColor: color }}
      />
    </div>
  );
}

const PROVIDER_MODES = [
  {
    id: "auto",
    title: "Auto (Local First)",
    description: "Prefers offline Ollama; falls back to Gemini, Groq, or OpenRouter when online.",
    icon: Sparkles,
  },
  {
    id: "ollama",
    title: "Ollama (Offline)",
    description: "Runs strictly offline on your CPU/GPU. Zero cloud traffic.",
    icon: Cpu,
  },
  {
    id: "gemini",
    title: "Google Gemini",
    description: "Free-tier cloud API by Google with strong reasoning & large context.",
    icon: Cloud,
  },
  {
    id: "groq",
    title: "Groq Cloud",
    description: "Free-tier ultra-fast inference for Llama & Qwen models.",
    icon: Cloud,
  },
  {
    id: "openrouter",
    title: "OpenRouter (Free)",
    description: "Access multiple free-tier community & open-weight models via one key.",
    icon: Cloud,
  },
];

export default function AiSettings() {
  const { applyUpdatedSettings, refreshSystem } = useSystem();

  const [hardware, setHardware] = useState(null);
  const [recommendations, setRecommendations] = useState(null);
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testingGemini, setTestingGemini] = useState(false);
  const [geminiTestResult, setGeminiTestResult] = useState(null);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [errorMsg, setErrorMsg] = useState(null);
  const [toast, setToast] = useState(null);

  const loadAll = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const [hw, rec, cfg] = await Promise.all([
        emberApi.getHardware(),
        emberApi.getHardwareRecommendations(),
        emberApi.getAISettings(),
      ]);
      setHardware(hw);
      setRecommendations(rec);
      setSettings(cfg);
      applyUpdatedSettings(cfg);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(extractApiError(err, "Failed to load hardware and AI settings."));
    } finally {
      setLoading(false);
    }
  }, [applyUpdatedSettings]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const updateSettings = async (patch, successMessage = "Settings updated.") => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const updated = await emberApi.updateAISettings(patch);
      setSettings(updated);
      applyUpdatedSettings(updated);
      await refreshSystem({ silent: true });
      setToast({ type: "success", message: successMessage });
    } catch (err) {
      const msg = extractApiError(err, "Failed to save settings.");
      setErrorMsg(msg);
      setToast({ type: "error", message: msg });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveGeminiKey = async (e) => {
    e.preventDefault();
    const trimmed = apiKeyInput.trim();
    if (!trimmed) return;
    await updateSettings(
      { gemini_api_key: trimmed },
      "Gemini API key saved securely on the backend."
    );
    setApiKeyInput("");
    setGeminiTestResult(null);
  };

  const handleClearGeminiKey = async () => {
    await updateSettings(
      { clear_gemini_api_key: true },
      "Gemini API key removed from backend storage."
    );
    setGeminiTestResult(null);
  };

  const handleTestGemini = async () => {
    setTestingGemini(true);
    setGeminiTestResult(null);
    try {
      const res = await emberApi.testGeminiConnection(apiKeyInput.trim() || null);
      setGeminiTestResult(res);
      if (res.ok) {
        setToast({ type: "success", message: res.message });
      } else {
        setToast({ type: "error", message: res.message });
      }
    } catch (err) {
      setGeminiTestResult({ ok: false, message: extractApiError(err, "Connection test failed.") });
    } finally {
      setTestingGemini(false);
    }
  };

  if (loading && !settings) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 flex items-center justify-center gap-2.5 text-sm" style={{ color: "var(--text-secondary)" }}>
        <Loader2 size={18} className="animate-spin" style={{ color: "var(--accent-amber)" }} />
        Detecting local hardware and provider status...
      </div>
    );
  }

  const gpu = hardware?.gpus?.[0] || null;
  const activeRoute = settings?.active_chat_route;

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8 space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight" style={{ color: "var(--text-primary)" }}>
            Hardware & Adaptive AI Engine
          </h2>
          <p className="text-xs sm:text-sm mt-0.5" style={{ color: "var(--text-secondary)" }}>
            Inspect your machine specs, choose local or cloud execution, and control document privacy.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadAll({ silent: true })}
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium ember-btn-secondary"
        >
          <RefreshCw size={14} className={saving ? "animate-spin" : ""} />
          Re-scan Hardware
        </button>
      </div>

      {errorMsg && (
        <div
          className="rounded-xl px-4 py-3 text-xs sm:text-sm flex items-start gap-2.5"
          style={{
            backgroundColor: "var(--status-err-bg)",
            border: "1px solid rgba(239, 68, 68, 0.28)",
            color: "var(--text-primary)",
          }}
          role="alert"
        >
          <AlertTriangle size={16} className="shrink-0 mt-0.5" style={{ color: "var(--status-err)" }} />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Active Route Banner */}
      {activeRoute && (
        <section
          className="ember-card rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
          style={{
            borderColor:
              activeRoute.execution_mode === "cloud"
                ? "var(--accent-border)"
                : "rgba(34, 197, 94, 0.26)",
          }}
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                Active Execution Route
              </span>
              <StatusBadge
                tone={
                  !activeRoute.available
                    ? "err"
                    : activeRoute.execution_mode === "cloud"
                    ? "warn"
                    : "ok"
                }
                label={
                  !activeRoute.available
                    ? "Unavailable"
                    : activeRoute.execution_mode === "cloud"
                    ? `Cloud · ${PROVIDER_LABELS[activeRoute.provider] || activeRoute.provider}`
                    : "Local · Ollama"
                }
              />
            </div>
            <p className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
              {activeRoute.available
                ? `${activeRoute.provider.toUpperCase()} — ${activeRoute.model}`
                : "No active AI provider"}
            </p>
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              {activeRoute.reason}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-x-5 gap-y-1 text-xs shrink-0 sm:text-right" style={{ color: "var(--text-secondary)" }}>
            <div>
              Ollama:{" "}
              <strong style={{ color: settings?.ollama_status?.available ? "var(--status-ok)" : "var(--status-warn)" }}>
                {settings?.ollama_status?.available ? "Online" : "Offline"}
              </strong>
            </div>
            <div>
              Gemini:{" "}
              <strong
                style={{
                  color: settings?.gemini_status?.available
                    ? "var(--status-ok)"
                    : settings?.gemini_configured
                    ? "var(--status-err)"
                    : "var(--text-muted)",
                }}
              >
                {settings?.gemini_status?.available
                  ? "Connected"
                  : settings?.gemini_configured
                  ? "Error"
                  : "Not set"}
              </strong>
            </div>
            <div>
              Groq:{" "}
              <strong
                style={{
                  color: settings?.groq_status?.available
                    ? "var(--status-ok)"
                    : settings?.groq_configured
                    ? "var(--status-err)"
                    : "var(--text-muted)",
                }}
              >
                {settings?.groq_status?.available
                  ? "Connected"
                  : settings?.groq_configured
                  ? "Error"
                  : "Not set"}
              </strong>
            </div>
            <div>
              OpenRouter:{" "}
              <strong
                style={{
                  color: settings?.openrouter_status?.available
                    ? "var(--status-ok)"
                    : settings?.openrouter_configured
                    ? "var(--status-err)"
                    : "var(--text-muted)",
                }}
              >
                {settings?.openrouter_status?.available
                  ? "Connected"
                  : settings?.openrouter_configured
                  ? "Error"
                  : "Not set"}
              </strong>
            </div>
          </div>
        </section>
      )}

      {/* Live Resource Monitoring (3s polling, pauses when inactive) */}
      <LiveResourceMonitoring />

      {/* Provider Mode Selector */}
      <section className="ember-card rounded-xl p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
            Execution Mode & Provider Selection
          </h3>
          <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
            Override automatic selection anytime. All study modules share the same provider interface.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {PROVIDER_MODES.map(({ id, title, description, icon: Icon }) => {
            const active = settings?.provider_mode === id;
            return (
              <button
                key={id}
                type="button"
                disabled={saving}
                onClick={() => updateSettings({ provider_mode: id }, `Switched mode to ${title}.`)}
                className="rounded-xl p-4 text-left transition-colors space-y-2 disabled:opacity-60"
                style={{
                  backgroundColor: active ? "var(--accent-soft)" : "var(--bg-primary)",
                  border: `1px solid ${active ? "var(--accent-border)" : "var(--border-subtle)"}`,
                }}
              >
                <div className="flex items-center justify-between">
                  <Icon
                    size={17}
                    style={{ color: active ? "var(--accent-amber)" : "var(--text-secondary)" }}
                  />
                  {active && (
                    <span
                      className="text-[10px] font-semibold uppercase tracking-wider"
                      style={{ color: "var(--accent-amber)" }}
                    >
                      Active
                    </span>
                  )}
                </div>
                <div className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                  {title}
                </div>
                <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  {description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Hardware Specifications & Recommendations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Hardware Specs */}
        <section className="ember-card rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                Detected Hardware Specifications
              </h3>
              <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
                Inspected locally via FastAPI backend (psutil + NVIDIA telemetry)
              </p>
            </div>
            {recommendations && (
              <StatusBadge tone="ok" label={recommendations.tier_label} dot={false} />
            )}
          </div>

          <div className="space-y-3 text-xs">
            <div
              className="rounded-lg p-3.5 space-y-1"
              style={{ backgroundColor: "var(--bg-primary)", border: "1px solid var(--border-subtle)" }}
            >
              <div className="flex items-center gap-2" style={{ color: "var(--text-muted)" }}>
                <Monitor size={13} /> Operating System
              </div>
              <div className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                {hardware ? `${hardware.os_name} ${hardware.os_release} (${hardware.architecture})` : "—"}
              </div>
            </div>

            <div
              className="rounded-lg p-3.5 space-y-1"
              style={{ backgroundColor: "var(--bg-primary)", border: "1px solid var(--border-subtle)" }}
            >
              <div className="flex items-center gap-2" style={{ color: "var(--text-muted)" }}>
                <Cpu size={13} /> Processor (CPU)
              </div>
              <div className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                {hardware?.cpu_name || "—"}
              </div>
              <div style={{ color: "var(--text-secondary)" }}>
                {hardware
                  ? `${hardware.cpu_physical_cores} physical cores · ${hardware.cpu_logical_cores} threads · ${hardware.cpu_usage_percent}% load`
                  : ""}
              </div>
            </div>

            <div
              className="rounded-lg p-3.5 space-y-2"
              style={{ backgroundColor: "var(--bg-primary)", border: "1px solid var(--border-subtle)" }}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2" style={{ color: "var(--text-muted)" }}>
                  <HardDrive size={13} /> System RAM
                </span>
                <span className="font-medium" style={{ color: "var(--text-primary)" }}>
                  {hardware
                    ? `${hardware.ram_available_gb.toFixed(1)} GB free / ${hardware.ram_total_gb.toFixed(1)} GB`
                    : "—"}
                </span>
              </div>
              <UsageBar
                percent={hardware?.ram_used_percent || 0}
                tone={(hardware?.ram_used_percent || 0) > 85 ? "err" : "amber"}
              />
            </div>

            <div
              className="rounded-lg p-3.5 space-y-2"
              style={{ backgroundColor: "var(--bg-primary)", border: "1px solid var(--border-subtle)" }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2" style={{ color: "var(--text-muted)" }}>
                  <Sparkles size={13} /> GPU & VRAM
                </span>
                {gpu && (
                  <span className="font-medium" style={{ color: "var(--text-primary)" }}>
                    {gpu.free_vram_gb.toFixed(1)} GB free / {gpu.total_vram_gb.toFixed(1)} GB
                  </span>
                )}
              </div>
              {gpu ? (
                <>
                  <div className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                    {gpu.name}
                  </div>
                  <UsageBar percent={gpu.used_percent} tone="ok" />
                  <div className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                    Driver {gpu.driver_version || "N/A"}
                    {gpu.utilization_percent !== null ? ` · ${gpu.utilization_percent}% util` : ""}
                  </div>
                </>
              ) : (
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  {hardware?.gpu_detection_note || "No dedicated GPU detected."}
                </p>
              )}
            </div>
          </div>
        </section>

        {/* Model Recommendations */}
        <section className="ember-card rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
              Recommended AI Configuration
            </h3>
            <p className="text-xs mt-1 leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              {recommendations?.summary}
            </p>
          </div>

          <div className="space-y-2">
            {(recommendations?.recommended_models || []).map((rec) => {
              const badge = fitBadge(rec.fit);
              return (
                <div
                  key={rec.name}
                  className="rounded-lg p-3 space-y-1.5"
                  style={{
                    backgroundColor: "var(--bg-primary)",
                    border: "1px solid var(--border-subtle)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs font-semibold truncate" style={{ color: "var(--text-primary)" }}>
                        {rec.display_name}
                      </span>
                      <span className="text-[10px] font-mono" style={{ color: "var(--text-muted)" }}>
                        {rec.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {rec.installed && (
                        <StatusBadge tone="ok" label="Installed" dot={false} />
                      )}
                      <StatusBadge tone={badge.tone} label={badge.label} dot={false} />
                    </div>
                  </div>
                  <p className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                    {rec.purpose}
                  </p>
                  <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                    ~{rec.approx_size_gb} GB · {rec.quantization} · Pull manually:{" "}
                    <code className="font-mono">ollama pull {rec.name}</code>
                  </div>
                </div>
              );
            })}
          </div>

          {recommendations?.cautions?.length > 0 && (
            <div
              className="rounded-lg px-3.5 py-2.5 text-xs space-y-1"
              style={{
                backgroundColor: "var(--status-warn-bg)",
                border: "1px solid rgba(245, 158, 11, 0.26)",
                color: "var(--text-primary)",
              }}
            >
              {recommendations.cautions.map((c) => (
                <p key={c}>• {c}</p>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Ollama & Gemini Configuration */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Ollama Models */}
        <section className="ember-card rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                Local Ollama Models
              </h3>
              <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
                Default model when running locally
              </p>
            </div>
            <StatusBadge
              tone={settings?.ollama_status?.available ? "ok" : "warn"}
              label={settings?.ollama_status?.available ? "Connected" : "Offline"}
            />
          </div>

          <div className="space-y-2">
            {(settings?.installed_ollama_models || [])
              .filter((m) => !m.is_embedding_model)
              .map((model) => {
                const selected = model.name === settings?.ollama_model;
                const badge = fitBadge(model.fit);
                return (
                  <button
                    key={model.name}
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      updateSettings(
                        { ollama_model: model.name },
                        `Default local model set to ${model.name}.`
                      )
                    }
                    className="w-full flex items-center justify-between rounded-lg px-3.5 py-2.5 text-left transition-colors"
                    style={{
                      backgroundColor: selected ? "var(--accent-soft)" : "var(--bg-primary)",
                      border: `1px solid ${
                        selected ? "var(--accent-border)" : "var(--border-subtle)"
                      }`,
                    }}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate" style={{ color: "var(--text-primary)" }}>
                        {model.name}
                      </div>
                      <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                        {[model.parameter_size, model.quantization_level, formatBytes(model.size_bytes)]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 ml-2">
                      <StatusBadge tone={badge.tone} label={badge.label} dot={false} />
                      {selected && (
                        <CheckCircle2 size={15} style={{ color: "var(--accent-amber)" }} />
                      )}
                    </div>
                  </button>
                );
              })}

            {settings?.ollama_status?.error && (
              <p className="text-xs" style={{ color: "var(--status-warn)" }}>
                {settings.ollama_status.error}
              </p>
            )}
          </div>
        </section>

        {/* Google Gemini API Configuration */}
        <section className="ember-card rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                Google Gemini API (Cloud)
              </h3>
              <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
                Keys stay exclusively on the local backend
              </p>
            </div>
            <StatusBadge
              tone={
                settings?.gemini_status?.available
                  ? "ok"
                  : settings?.gemini_configured
                  ? "err"
                  : "neutral"
              }
              label={
                settings?.gemini_status?.available
                  ? "Connected"
                  : settings?.gemini_configured
                  ? "Check Key"
                  : "Not Set"
              }
            />
          </div>

          <form onSubmit={handleSaveGeminiKey} className="space-y-3">
            <div className="space-y-1.5">
              <label
                htmlFor="gemini-key-input"
                className="flex items-center justify-between text-xs"
                style={{ color: "var(--text-secondary)" }}
              >
                <span className="inline-flex items-center gap-1.5">
                  <KeyRound size={13} /> API Key
                </span>
                {settings?.gemini_key_masked && (
                  <span className="font-mono text-[11px]" style={{ color: "var(--text-muted)" }}>
                    Saved: {settings.gemini_key_masked}
                  </span>
                )}
              </label>
              <input
                id="gemini-key-input"
                type="password"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={
                  settings?.gemini_configured
                    ? "Enter a new key to replace the saved key..."
                    : "Paste your Google Gemini API key..."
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
                onClick={handleTestGemini}
                disabled={testingGemini || (!apiKeyInput.trim() && !settings?.gemini_configured)}
                className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium ember-btn-secondary"
              >
                {testingGemini && <Loader2 size={13} className="animate-spin" />}
                Test Connection
              </button>
              {settings?.gemini_configured && (
                <button
                  type="button"
                  onClick={handleClearGeminiKey}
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

          {geminiTestResult && (
            <div
              className="rounded-lg px-3 py-2 text-xs"
              style={{
                backgroundColor: geminiTestResult.ok ? "var(--status-ok-bg)" : "var(--status-err-bg)",
                color: "var(--text-primary)",
                border: `1px solid ${
                  geminiTestResult.ok ? "rgba(34, 197, 94, 0.26)" : "rgba(239, 68, 68, 0.28)"
                }`,
              }}
            >
              {geminiTestResult.message}
            </div>
          )}

          {settings?.gemini_models?.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <label className="text-xs block" style={{ color: "var(--text-secondary)" }}>
                Default Gemini Model
              </label>
              <select
                value={settings.gemini_model}
                onChange={(e) =>
                  updateSettings(
                    { gemini_model: e.target.value },
                    `Default Gemini model set to ${e.target.value}.`
                  )
                }
                disabled={saving}
                className="w-full rounded-lg px-3 py-2 text-xs ember-input"
              >
                {settings.gemini_models.map((m) => (
                  <option key={m.name} value={m.name}>
                    {m.display_name} ({m.name})
                  </option>
                ))}
              </select>
            </div>
          )}

          {settings?.gemini_configured && settings?.gemini_status?.error && !geminiTestResult && (
            <p className="text-xs" style={{ color: "var(--status-err)" }}>
              {settings.gemini_status.error}
            </p>
          )}

          <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
            Free-tier API quotas are rate-limited. If Gemini returns a 429 quota error, switch
            to Groq, OpenRouter, or offline Ollama for uninterrupted studying.
          </p>
        </section>
      </div>

      {/* Additional Free-Tier Cloud AI Providers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <CloudProviderCard
          title="Groq API (Free-Tier Cloud)"
          subtitle="Ultra-fast Llama & Qwen inference · Keys stay on backend"
          keyPlaceholder="Paste your Groq API key (gsk_...)..."
          helperNote="Get a free key at console.groq.com. Automatically falls back if rate-limited."
          configured={Boolean(settings?.groq_configured)}
          available={Boolean(settings?.groq_status?.available)}
          keyMasked={settings?.groq_key_masked}
          errorText={settings?.groq_status?.error}
          models={settings?.groq_models || []}
          selectedModel={settings?.groq_model || ""}
          saving={saving}
          onSaveKey={(key) =>
            updateSettings({ groq_api_key: key }, "Groq API key saved securely on the backend.")
          }
          onClearKey={() =>
            updateSettings({ clear_groq_api_key: true }, "Groq API key removed.")
          }
          onTestKey={(key) => emberApi.testGroqConnection(key)}
          onChangeModel={(model) =>
            updateSettings({ groq_model: model }, `Default Groq model set to ${model}.`)
          }
        />

        <CloudProviderCard
          title="OpenRouter API (Free Models)"
          subtitle="Filters `:free` models automatically · Keys stay on backend"
          keyPlaceholder="Paste your OpenRouter API key (sk-or-...)..."
          helperNote="Get a free key at openrouter.ai. Only free-tier models are listed to avoid surprise charges."
          configured={Boolean(settings?.openrouter_configured)}
          available={Boolean(settings?.openrouter_status?.available)}
          keyMasked={settings?.openrouter_key_masked}
          errorText={settings?.openrouter_status?.error}
          models={settings?.openrouter_models || []}
          selectedModel={settings?.openrouter_model || ""}
          saving={saving}
          onSaveKey={(key) =>
            updateSettings(
              { openrouter_api_key: key },
              "OpenRouter API key saved securely on the backend."
            )
          }
          onClearKey={() =>
            updateSettings({ clear_openrouter_api_key: true }, "OpenRouter API key removed.")
          }
          onTestKey={(key) => emberApi.testOpenRouterConnection(key)}
          onChangeModel={(model) =>
            updateSettings({ openrouter_model: model }, `Default OpenRouter model set to ${model}.`)
          }
        />
      </div>

      {/* Privacy Preferences */}
      <section className="ember-card rounded-xl p-5 space-y-3">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="flex items-center gap-2">
              <ShieldCheck size={16} style={{ color: "var(--accent-amber)" }} />
              <h3 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                Privacy & Cloud Document Processing
              </h3>
            </div>
            <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              Document embeddings and ChromaDB vectors are always stored locally on your machine.
              When enabled below, retrieved excerpts from your uploaded PDFs/PPTXs may be sent to
              Google Gemini when Gemini is active. Leave disabled to guarantee private documents
              never leave your device.
            </p>
          </div>

          <label className="relative inline-flex items-center cursor-pointer shrink-0 pt-1">
            <input
              type="checkbox"
              className="sr-only peer"
              checked={Boolean(settings?.allow_cloud_documents)}
              disabled={saving}
              onChange={(e) =>
                updateSettings(
                  { allow_cloud_documents: e.target.checked },
                  e.target.checked
                    ? "Explicit consent granted for cloud document Q&A."
                    : "Cloud document processing disabled (local-only)."
                )
              }
            />
            <div
              className="w-11 h-6 rounded-full transition-colors peer-checked:bg-amber-500"
              style={{
                backgroundColor: settings?.allow_cloud_documents
                  ? "var(--accent-amber)"
                  : "var(--border-strong)",
              }}
            >
              <div
                className={`h-5 w-5 rounded-full bg-white shadow transform transition-transform mt-0.5 ${
                  settings?.allow_cloud_documents ? "translate-x-5.5" : "translate-x-0.5"
                }`}
              />
            </div>
          </label>
        </div>

        <div className="text-xs font-medium" style={{ color: settings?.allow_cloud_documents ? "var(--status-warn)" : "var(--status-ok)" }}>
          {settings?.allow_cloud_documents
            ? "Consent enabled: retrieved excerpts may be sent to Gemini when Cloud mode is selected."
            : "Local-only enforced: EMBER will block sending uploaded document excerpts to cloud AI."}
        </div>
      </section>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
