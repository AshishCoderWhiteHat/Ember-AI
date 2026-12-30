import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  Cpu,
  Database,
  FileText,
  HelpCircle,
  MessageSquare,
  RefreshCw,
  Server,
} from "lucide-react";
import { emberApi, extractApiError } from "../api/client";
import { useSystem } from "../context/SystemContext";
import StatusBadge from "../components/StatusBadge";
import EmberLogo from "../components/EmberLogo";
import { LiveClockWeatherRow, getGreetingForHour } from "../components/DashboardWidgets";

function formatBytes(bytes) {
  if (!bytes || Number.isNaN(bytes)) return "—";
  const gb = bytes / 1024 ** 3;
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  return `${(bytes / 1024 ** 2).toFixed(0)} MB`;
}

function formatRelativeTime(isoString) {
  if (!isoString) return "";
  const date = new Date(isoString);
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return date.toLocaleDateString();
}

export default function Dashboard() {
  const navigate = useNavigate();
  const {
    health,
    chatModels,
    embeddingModels,
    selectedModel,
    setSelectedModel,
    loading: systemLoading,
    refreshing,
    apiError,
    refreshSystem,
  } = useSystem();

  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState(null);

  const loadStats = useCallback(async () => {
    setStatsLoading(true);
    try {
      const data = await emberApi.getDashboardStats();
      setStats(data);
      setStatsError(null);
    } catch (err) {
      setStatsError(extractApiError(err));
    } finally {
      setStatsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const handleRefreshAll = async () => {
    await Promise.all([refreshSystem({ silent: true }), loadStats()]);
  };

  const ollamaOnline = Boolean(health?.ollama?.available);
  const backendOnline = Boolean(health);

  const statCards = [
    {
      label: "AI Conversations",
      value: statsLoading ? "—" : stats?.total_conversations ?? 0,
      note: stats?.total_messages ? `${stats.total_messages} messages saved` : "Local SQLite history",
      icon: MessageSquare,
    },
    {
      label: "Local Models",
      value: systemLoading ? "—" : chatModels.length,
      note: embeddingModels.length
        ? `+${embeddingModels.length} embedding model`
        : "Detected via Ollama",
      icon: Cpu,
    },
    {
      label: "Total Documents",
      value: statsLoading ? "—" : stats?.total_documents ?? 0,
      note: "Indexed locally in ChromaDB",
      icon: FileText,
    },
    {
      label: "Completed Quizzes",
      value: statsLoading ? "—" : stats?.completed_quizzes ?? 0,
      note: "Graded attempts saved in SQLite",
      icon: HelpCircle,
    },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8 space-y-6">
      {/* Editorial Hero Banner with Layered Overlay & Subtle Motion */}
      <section
        className="relative overflow-hidden rounded-2xl border min-h-[210px] sm:min-h-[240px] flex flex-col md:flex-row md:items-end md:justify-between gap-6 p-6 sm:p-8 ember-fade-in"
        style={{
          borderColor: "var(--border-strong)",
          boxShadow: "var(--shadow-card)",
          backgroundColor: "#141518",
        }}
      >
        {/* Background Image with Slow Ambient Drift */}
        <img
          src="/ember-banner.jpg"
          alt=""
          aria-hidden="true"
          className="ember-banner-bg pointer-events-none absolute inset-0 h-full w-full object-cover object-[75%_85%] opacity-85"
        />

        {/* Rich Charcoal Gradient Overlay for Crisp Readability */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "linear-gradient(95deg, rgba(17, 18, 20, 0.94) 0%, rgba(17, 18, 20, 0.80) 48%, rgba(17, 18, 20, 0.38) 100%)",
          }}
        />

        {/* Subtle Bottom Edge Vignette */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(17, 18, 20, 0.18) 0%, rgba(17, 18, 20, 0.05) 55%, rgba(17, 18, 20, 0.72) 100%)",
          }}
        />

        {/* Soft Breathing Warm Amber Accent */}
        <div
          aria-hidden="true"
          className="ember-ambient-glow pointer-events-none absolute -top-20 -right-16 h-64 w-64 rounded-full blur-3xl"
          style={{ backgroundColor: "rgba(245, 158, 11, 0.22)" }}
        />

        {/* Left Content */}
        <div className="relative z-10 space-y-3 max-w-2xl">
          <div className="inline-flex items-center gap-2.5 rounded-full px-3 py-1 backdrop-blur-xs"
            style={{
              backgroundColor: "rgba(17, 18, 20, 0.58)",
              border: "1px solid rgba(245, 158, 11, 0.32)",
            }}
          >
            <div className="ember-float-logo">
              <EmberLogo size={20} />
            </div>
            <span
              className="text-[11px] font-semibold uppercase tracking-widest"
              style={{ color: "#F59E0B" }}
            >
              EMBER Study Workspace
            </span>
          </div>

          <h2
            className="text-2xl sm:text-4xl font-semibold tracking-tight leading-tight"
            style={{ color: "#F5F5F4" }}
          >
            {getGreetingForHour(new Date().getHours())}.
            <br className="hidden sm:block" /> Ready to go deeper?
          </h2>

          <p
            className="text-sm leading-relaxed max-w-xl"
            style={{ color: "rgba(245, 245, 244, 0.78)" }}
          >
            Learn Smarter. Think Deeper. Go Further. Chat with offline Ollama or free cloud APIs
            (Gemini, Groq, OpenRouter), upload PDFs/PPTXs, and track your mastery in one calm workspace.
          </p>
        </div>

        {/* Right CTA Actions */}
        <div className="relative z-10 flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            to="/tutor"
            className="inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm ember-btn-primary"
          >
            <MessageSquare size={16} />
            Open AI Tutor
            <ArrowRight size={15} />
          </Link>
          <Link
            to="/documents"
            className="inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors"
            style={{
              backgroundColor: "rgba(25, 27, 31, 0.72)",
              border: "1px solid rgba(255, 255, 255, 0.16)",
              color: "#F5F5F4",
            }}
          >
            <FileText size={15} />
            Upload Docs
          </Link>
          <button
            type="button"
            onClick={handleRefreshAll}
            disabled={refreshing}
            className="inline-flex items-center gap-2 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors disabled:opacity-60"
            style={{
              backgroundColor: "rgba(25, 27, 31, 0.72)",
              border: "1px solid rgba(255, 255, 255, 0.16)",
              color: "#F5F5F4",
            }}
            title="Refresh backend and provider status"
          >
            <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} />
          </button>
        </div>
      </section>

      {/* Live Clock, Weather, Study Quote & Provider Strip */}
      <LiveClockWeatherRow />

      {/* Error Alert if Backend Unreachable */}
      {(apiError || statsError) && (
        <div
          className="rounded-xl px-4 py-3 text-sm flex items-start gap-3"
          style={{
            backgroundColor: "var(--status-err-bg)",
            border: "1px solid rgba(239, 68, 68, 0.28)",
            color: "var(--text-primary)",
          }}
          role="alert"
        >
          <Activity size={17} className="shrink-0 mt-0.5" style={{ color: "var(--status-err)" }} />
          <div>
            <p className="font-medium">Connection issue detected</p>
            <p className="mt-0.5 text-xs" style={{ color: "var(--text-secondary)" }}>
              {apiError || statsError}
            </p>
          </div>
        </div>
      )}

      {/* Metrics Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map(({ label, value, note, icon: Icon }, idx) => (
          <div
            key={label}
            className={`ember-card ember-card-interactive ember-fade-in ember-delay-${Math.min(idx + 1, 4)} rounded-xl p-5 space-y-3`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                {label}
              </span>
              <span
                className="flex h-8 w-8 items-center justify-center rounded-lg"
                style={{
                  backgroundColor: "var(--bg-primary)",
                  border: "1px solid var(--border-subtle)",
                  color: "var(--accent-amber)",
                }}
              >
                <Icon size={15} />
              </span>
            </div>
            <div>
              <div
                className="text-2xl font-semibold tracking-tight"
                style={{ color: "var(--text-primary)" }}
              >
                {value}
              </div>
              <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
                {note}
              </p>
            </div>
          </div>
        ))}
      </section>

      {/* Main Content Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Live System Status + Models */}
        <div className="lg:col-span-2 space-y-6">
          {/* Runtime Health */}
          <div className="ember-card rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                  Local System Health
                </h3>
                <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
                  Live status reported directly by the FastAPI backend
                </p>
              </div>
              <StatusBadge
                tone={
                  systemLoading
                    ? "neutral"
                    : backendOnline && ollamaOnline
                    ? "ok"
                    : backendOnline
                    ? "warn"
                    : "err"
                }
                label={
                  systemLoading
                    ? "Checking"
                    : health?.status === "healthy"
                    ? "Healthy"
                    : backendOnline
                    ? "Degraded"
                    : "Offline"
                }
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div
                className="rounded-lg p-3.5"
                style={{
                  backgroundColor: "var(--bg-primary)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                <div className="flex items-center gap-2 text-xs" style={{ color: "var(--text-secondary)" }}>
                  <Server size={14} style={{ color: "var(--accent-amber)" }} />
                  FastAPI Backend
                </div>
                <div className="mt-2 text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                  {systemLoading ? "Checking..." : backendOnline ? `Online · v${health.version}` : "Offline"}
                </div>
              </div>

              <div
                className="rounded-lg p-3.5"
                style={{
                  backgroundColor: "var(--bg-primary)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                <div className="flex items-center gap-2 text-xs" style={{ color: "var(--text-secondary)" }}>
                  <Database size={14} style={{ color: "var(--accent-amber)" }} />
                  SQLite Storage
                </div>
                <div className="mt-2 text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                  {systemLoading
                    ? "Checking..."
                    : health?.database_connected
                    ? "Connected"
                    : "Disconnected"}
                </div>
              </div>

              <div
                className="rounded-lg p-3.5"
                style={{
                  backgroundColor: "var(--bg-primary)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                <div className="flex items-center gap-2 text-xs" style={{ color: "var(--text-secondary)" }}>
                  <Cpu size={14} style={{ color: "var(--accent-amber)" }} />
                  Ollama Service
                </div>
                <div className="mt-2 text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                  {systemLoading
                    ? "Checking..."
                    : ollamaOnline
                    ? `Online${health.ollama.version ? ` · v${health.ollama.version}` : ""}`
                    : "Unavailable"}
                </div>
              </div>
            </div>

            {!systemLoading && health?.ollama?.error && (
              <div
                className="rounded-lg px-3.5 py-2.5 text-xs"
                style={{
                  backgroundColor: "var(--status-warn-bg)",
                  border: "1px solid rgba(245, 158, 11, 0.28)",
                  color: "var(--text-primary)",
                }}
              >
                {health.ollama.error}
              </div>
            )}
          </div>

          {/* Installed Ollama Models */}
          <div className="ember-card rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                  Installed Ollama Models
                </h3>
                <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
                  Select a local chat model for the AI Study Tutor
                </p>
              </div>
              {selectedModel && (
                <span className="text-xs font-medium" style={{ color: "var(--accent-amber)" }}>
                  Active: {selectedModel}
                </span>
              )}
            </div>

            {systemLoading ? (
              <p className="text-xs py-4" style={{ color: "var(--text-muted)" }}>
                Querying local Ollama service...
              </p>
            ) : chatModels.length === 0 && embeddingModels.length === 0 ? (
              <div
                className="rounded-lg p-5 text-center space-y-2"
                style={{
                  backgroundColor: "var(--bg-primary)",
                  border: "1px dashed var(--border-strong)",
                }}
              >
                <p className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                  No local Ollama models detected
                </p>
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Make sure Ollama is running and pull a compact model such as{" "}
                  <code className="font-mono">ollama pull llama3.2:3b</code>.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {chatModels.map((model) => {
                  const isActive = model.name === selectedModel;
                  return (
                    <button
                      key={model.name}
                      type="button"
                      onClick={() => setSelectedModel(model.name)}
                      className="w-full flex items-center justify-between rounded-lg px-3.5 py-3 text-left transition-colors"
                      style={{
                        backgroundColor: isActive ? "var(--accent-soft)" : "var(--bg-primary)",
                        border: `1px solid ${
                          isActive ? "var(--accent-border)" : "var(--border-subtle)"
                        }`,
                      }}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="text-sm font-medium truncate"
                            style={{ color: "var(--text-primary)" }}
                          >
                            {model.name}
                          </span>
                          {isActive && (
                            <span
                              className="text-[10px] font-semibold uppercase tracking-wide"
                              style={{ color: "var(--accent-amber)" }}
                            >
                              Selected
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-xs" style={{ color: "var(--text-muted)" }}>
                          {[
                            model.parameter_size,
                            model.quantization_level,
                            formatBytes(model.size_bytes),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      </div>
                      <span
                        className="text-xs font-medium shrink-0 ml-3"
                        style={{ color: isActive ? "var(--accent-amber)" : "var(--text-secondary)" }}
                      >
                        {isActive ? "Active" : "Use"}
                      </span>
                    </button>
                  );
                })}

                {embeddingModels.length > 0 && (
                  <div className="pt-2">
                    <p
                      className="text-[11px] font-medium uppercase tracking-wider mb-1.5"
                      style={{ color: "var(--text-muted)" }}
                    >
                      Embedding Models (Ready for Phase 4 RAG)
                    </p>
                    {embeddingModels.map((model) => (
                      <div
                        key={model.name}
                        className="flex items-center justify-between rounded-lg px-3.5 py-2 text-xs"
                        style={{
                          backgroundColor: "var(--bg-primary)",
                          border: "1px solid var(--border-subtle)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        <span className="font-medium">{model.name}</span>
                        <span>{formatBytes(model.size_bytes)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Recent Conversations */}
        <div className="ember-card rounded-xl p-5 flex flex-col space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                Recent Conversations
              </h3>
              <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
                Saved locally in SQLite
              </p>
            </div>
            <Link
              to="/tutor"
              className="text-xs font-medium"
              style={{ color: "var(--accent-amber)" }}
            >
              New chat
            </Link>
          </div>

          {statsLoading ? (
            <p className="text-xs py-6 text-center" style={{ color: "var(--text-muted)" }}>
              Loading history...
            </p>
          ) : !stats?.recent_conversations?.length ? (
            <div
              className="flex-1 flex flex-col items-center justify-center rounded-lg p-6 text-center space-y-3"
              style={{
                backgroundColor: "var(--bg-primary)",
                border: "1px dashed var(--border-strong)",
              }}
            >
              <MessageSquare size={20} style={{ color: "var(--text-muted)" }} />
              <div className="space-y-1">
                <p className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                  No conversations yet
                </p>
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Start a session with AI Tutor to ask academic questions locally.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate("/tutor")}
                className="rounded-lg px-3.5 py-2 text-xs ember-btn-primary"
              >
                Start First Chat
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {stats.recent_conversations.map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => navigate(`/tutor?c=${conv.id}`)}
                  className="w-full rounded-lg p-3 text-left transition-colors"
                  style={{
                    backgroundColor: "var(--bg-primary)",
                    border: "1px solid var(--border-subtle)",
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className="text-sm font-medium truncate"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {conv.title}
                    </span>
                    <span
                      className="text-[11px] shrink-0"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {formatRelativeTime(conv.updated_at)}
                    </span>
                  </div>
                  <p
                    className="mt-1 text-xs line-clamp-1"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {conv.last_message_preview || `${conv.message_count} messages`}
                  </p>
                  <div className="mt-2 flex items-center gap-2 text-[11px]" style={{ color: "var(--text-muted)" }}>
                    <span>{conv.model}</span>
                    <span>•</span>
                    <span>{conv.message_count} msgs</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
