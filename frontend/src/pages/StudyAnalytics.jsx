import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BookOpen,
  Calendar,
  FileText,
  HelpCircle,
  Layers,
  MessageSquare,
  RefreshCw,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { emberApi, extractApiError } from "../api/client";
import StatusBadge from "../components/StatusBadge";

const TOOLTIP_STYLE = {
  backgroundColor: "var(--bg-card)",
  border: "1px solid var(--border-strong)",
  borderRadius: "10px",
  color: "var(--text-primary)",
  fontSize: "12px",
};

const ACTIVITY_ICON = {
  chat: MessageSquare,
  document: FileText,
  note: BookOpen,
  summary: Sparkles,
  quiz: HelpCircle,
  flashcards: Layers,
};

function formatRelativeTime(iso) {
  if (!iso) return "";
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(iso).toLocaleDateString();
}

export default function StudyAnalytics() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const loadAnalytics = useCallback(async ({ silent = false } = {}) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await emberApi.getAnalyticsOverview(14);
      setData(res);
      setError(null);
    } catch (err) {
      setError(extractApiError(err, "Failed to load study analytics."));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  if (loading && !data) {
    return (
      <div
        className="mx-auto max-w-6xl px-4 py-12 text-center text-sm"
        style={{ color: "var(--text-secondary)" }}
      >
        Loading study analytics from local SQLite...
      </div>
    );
  }

  const totals = data?.totals || {};
  const trend = data?.quiz_score_trend || [];
  const daily = data?.daily_activity || [];
  const weakTopics = data?.weak_topics || [];
  const topicPerf = data?.topic_performance || [];
  const recent = data?.recent_activity || [];
  const hasAnyActivity = daily.some((d) => d.total > 0);

  const kpis = [
    {
      label: "Completed Quizzes",
      value: totals.completed_quizzes ?? 0,
      note: `${totals.total_quizzes ?? 0} quizzes created`,
      icon: HelpCircle,
    },
    {
      label: "Average Quiz Score",
      value:
        totals.average_quiz_score !== null && totals.average_quiz_score !== undefined
          ? `${totals.average_quiz_score}%`
          : "—",
      note: totals.completed_quizzes ? "Across graded attempts" : "Complete a quiz to track",
      icon: TrendingUp,
    },
    {
      label: "Flashcard Mastery",
      value:
        totals.flashcard_mastery_percent !== null && totals.flashcard_mastery_percent !== undefined
          ? `${totals.flashcard_mastery_percent}%`
          : "—",
      note: `${totals.known_flashcards ?? 0}/${totals.total_flashcards ?? 0} cards known`,
      icon: Layers,
    },
    {
      label: "Active Days (14d)",
      value: `${totals.active_days_last_14 ?? 0}/14`,
      note: `${totals.total_notes ?? 0} notes · ${totals.total_documents ?? 0} docs`,
      icon: Calendar,
    },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight" style={{ color: "var(--text-primary)" }}>
            Study Analytics & Progress
          </h2>
          <p className="text-xs sm:text-sm mt-0.5" style={{ color: "var(--text-secondary)" }}>
            Tracked exclusively from your real local SQLite sessions, quizzes, notes, and flashcards.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadAnalytics({ silent: true })}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium ember-btn-secondary"
        >
          <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      {error && (
        <div
          className="rounded-xl px-4 py-3 text-xs sm:text-sm flex items-start gap-2.5"
          style={{
            backgroundColor: "var(--status-err-bg)",
            border: "1px solid rgba(239, 68, 68, 0.28)",
            color: "var(--text-primary)",
          }}
        >
          <AlertTriangle size={16} className="shrink-0 mt-0.5" style={{ color: "var(--status-err)" }} />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map(({ label, value, note, icon: Icon }) => (
          <div key={label} className="ember-card rounded-xl p-5 space-y-3">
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
              <div className="text-2xl font-semibold tracking-tight" style={{ color: "var(--text-primary)" }}>
                {value}
              </div>
              <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
                {note}
              </p>
            </div>
          </div>
        ))}
      </section>

      {/* Charts Row */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Quiz Performance Trend */}
        <div className="ember-card rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                Quiz Performance Trend
              </h3>
              <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
                Percentage scores across your completed attempts
              </p>
            </div>
            <TrendingUp size={16} style={{ color: "var(--accent-amber)" }} />
          </div>

          {trend.length === 0 ? (
            <div
              className="h-60 rounded-lg flex flex-col items-center justify-center text-center px-6 space-y-2.5"
              style={{
                backgroundColor: "var(--bg-primary)",
                border: "1px dashed var(--border-strong)",
              }}
            >
              <HelpCircle size={20} style={{ color: "var(--text-muted)" }} />
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                No completed quizzes yet. Take a quiz to chart your score progression.
              </p>
              <Link to="/quizzes" className="rounded-lg px-3 py-1.5 text-xs ember-btn-primary">
                Open Quiz Center
              </Link>
            </div>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trend} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="emberScoreFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#F59E0B" stopOpacity={0.32} />
                      <stop offset="95%" stopColor="#F59E0B" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="var(--border-subtle)" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="label"
                    stroke="var(--text-muted)"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    stroke="var(--text-muted)"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => `${v}%`}
                  />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    formatter={(val, _name, item) => [
                      `${val}% (${item.payload.correct_count}/${item.payload.total_questions})`,
                      item.payload.quiz_title,
                    ]}
                  />
                  <Area
                    type="monotone"
                    dataKey="score"
                    stroke="#F59E0B"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#emberScoreFill)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 14-Day Study Activity */}
        <div className="ember-card rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                Study Activity (Last 14 Days)
              </h3>
              <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
                Chats, uploaded files, notes, summaries, decks & quiz attempts
              </p>
            </div>
            <BarChart3 size={16} style={{ color: "var(--accent-amber)" }} />
          </div>

          {!hasAnyActivity ? (
            <div
              className="h-60 rounded-lg flex flex-col items-center justify-center text-center px-6 space-y-2"
              style={{
                backgroundColor: "var(--bg-primary)",
                border: "1px dashed var(--border-strong)",
              }}
            >
              <Activity size={20} style={{ color: "var(--text-muted)" }} />
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                Start chatting, uploading PDFs, or generating notes to build your activity timeline.
              </p>
            </div>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={daily} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid stroke="var(--border-subtle)" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="label"
                    stroke="var(--text-muted)"
                    fontSize={10}
                    tickLine={false}
                    axisLine={false}
                    interval={1}
                  />
                  <YAxis
                    allowDecimals={false}
                    stroke="var(--text-muted)"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="chats" name="Tutor prompts" stackId="a" fill="#F59E0B" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="study_items" name="Notes/Summaries/Decks" stackId="a" fill="#EA8A36" />
                  <Bar dataKey="quizzes" name="Quizzes" stackId="a" fill="#22C55E" />
                  <Bar dataKey="documents" name="Documents" stackId="a" fill="#71717A" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      {/* Weak Topics + Recent History */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Weak Topics & Topic Mastery */}
        <div className="lg:col-span-7 ember-card rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                Topic Accuracy & Weak Areas
              </h3>
              <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
                Topics scoring below 70% accuracy are flagged for revision
              </p>
            </div>
            <StatusBadge
              tone={weakTopics.length > 0 ? "warn" : "ok"}
              label={weakTopics.length > 0 ? `${weakTopics.length} to review` : "No weak topics"}
              dot={false}
            />
          </div>

          {topicPerf.length === 0 ? (
            <div
              className="rounded-lg p-6 text-center space-y-1.5"
              style={{
                backgroundColor: "var(--bg-primary)",
                border: "1px dashed var(--border-strong)",
              }}
            >
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                Topic-level insights appear automatically once you submit at least one quiz.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {topicPerf.map((t) => (
                <div
                  key={t.topic}
                  className="rounded-lg p-3.5 space-y-2"
                  style={{
                    backgroundColor: "var(--bg-primary)",
                    border: `1px solid ${t.is_weak ? "rgba(245, 158, 11, 0.3)" : "var(--border-subtle)"}`,
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                        {t.topic}
                      </span>
                      {t.is_weak && <StatusBadge tone="warn" label="Weak Topic" dot={false} />}
                    </div>
                    <span className="text-xs font-semibold" style={{ color: t.is_weak ? "var(--accent-amber)" : "var(--status-ok)" }}>
                      {t.accuracy_percent}% ({t.correct_questions}/{t.total_questions})
                    </span>
                  </div>

                  <div
                    className="h-2 w-full rounded-full overflow-hidden"
                    style={{ backgroundColor: "var(--bg-secondary)" }}
                  >
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.max(0, Math.min(100, t.accuracy_percent))}%`,
                        backgroundColor: t.is_weak ? "var(--accent-amber)" : "var(--status-ok)",
                      }}
                    />
                  </div>

                  {t.is_weak && (
                    <div className="flex items-center gap-3 text-[11px] pt-0.5">
                      <Link to="/notes" style={{ color: "var(--accent-amber)" }}>
                        Generate revision notes →
                      </Link>
                      <Link to="/tutor" style={{ color: "var(--text-secondary)" }}>
                        Ask AI Tutor →
                      </Link>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Study History */}
        <div className="lg:col-span-5 ember-card rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
              Recent Study History
            </h3>
            <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
              Latest actions across all EMBER modules
            </p>
          </div>

          {recent.length === 0 ? (
            <div
              className="rounded-lg p-6 text-center text-xs"
              style={{
                backgroundColor: "var(--bg-primary)",
                border: "1px dashed var(--border-strong)",
                color: "var(--text-secondary)",
              }}
            >
              Your recent study activity will show up here.
            </div>
          ) : (
            <div className="space-y-2">
              {recent.map((item, idx) => {
                const Icon = ACTIVITY_ICON[item.kind] || Activity;
                return (
                  <Link
                    key={`${item.kind}-${idx}-${item.timestamp}`}
                    to={item.route}
                    className="flex items-start gap-3 rounded-lg p-3 transition-colors"
                    style={{
                      backgroundColor: "var(--bg-primary)",
                      border: "1px solid var(--border-subtle)",
                    }}
                  >
                    <span
                      className="flex h-7 w-7 items-center justify-center rounded-md shrink-0 mt-0.5"
                      style={{
                        backgroundColor: "var(--accent-soft)",
                        color: "var(--accent-amber)",
                      }}
                    >
                      <Icon size={13} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium truncate" style={{ color: "var(--text-primary)" }}>
                          {item.title}
                        </span>
                        <span className="text-[10px] shrink-0" style={{ color: "var(--text-muted)" }}>
                          {formatRelativeTime(item.timestamp)}
                        </span>
                      </div>
                      <p className="text-[11px] truncate mt-0.5" style={{ color: "var(--text-muted)" }}>
                        {item.detail}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
