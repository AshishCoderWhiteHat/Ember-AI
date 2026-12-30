import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  HelpCircle,
  Loader2,
  RotateCcw,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import { emberApi, extractApiError } from "../api/client";
import { useSystem } from "../context/SystemContext";
import DocumentScopePicker from "../components/DocumentScopePicker";
import ModelPickerBar from "../components/ModelPickerBar";
import StatusBadge from "../components/StatusBadge";
import Toast from "../components/Toast";

export default function QuizCenter() {
  const { activeProvider, selectedModel } = useSystem();

  const [quizzes, setQuizzes] = useState([]);
  const [activeQuiz, setActiveQuiz] = useState(null);
  const [answers, setAnswers] = useState({});
  const [attemptResult, setAttemptResult] = useState(null);

  const [topic, setTopic] = useState("");
  const [difficulty, setDifficulty] = useState("medium");
  const [questionType, setQuestionType] = useState("mixed");
  const [questionCount, setQuestionCount] = useState(5);
  const [selectedDocIds, setSelectedDocIds] = useState([]);

  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [toast, setToast] = useState(null);

  const loadQuizzes = useCallback(async () => {
    setLoading(true);
    try {
      const data = await emberApi.getQuizzes();
      setQuizzes(data);
    } catch (err) {
      setErrorMsg(extractApiError(err, "Failed to load quizzes."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadQuizzes();
  }, [loadQuizzes]);

  const openQuiz = async (id) => {
    setErrorMsg(null);
    setAttemptResult(null);
    setAnswers({});
    try {
      const detail = await emberApi.getQuiz(id);
      setActiveQuiz(detail);
    } catch (err) {
      setToast({ type: "error", message: extractApiError(err, "Failed to open quiz.") });
    }
  };

  const handleGenerate = async (e) => {
    e.preventDefault();
    if (!topic.trim() || generating) return;
    setGenerating(true);
    setErrorMsg(null);
    setAttemptResult(null);
    setAnswers({});
    try {
      const created = await emberApi.generateQuiz({
        topic: topic.trim(),
        difficulty,
        question_type: questionType,
        question_count: Number(questionCount),
        document_ids: selectedDocIds.length ? selectedDocIds : null,
        provider: activeProvider || null,
        model: selectedModel || null,
      });
      setActiveQuiz(created);
      setTopic("");
      loadQuizzes();
      setToast({ type: "success", message: `Quiz "${created.title}" generated and validated.` });
    } catch (err) {
      const msg = extractApiError(err, "Failed to generate quiz.");
      setErrorMsg(msg);
      setToast({ type: "error", message: msg });
    } finally {
      setGenerating(false);
    }
  };

  const handleSubmit = async () => {
    if (!activeQuiz || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const result = await emberApi.submitQuiz(activeQuiz.id, answers);
      setAttemptResult(result);
      loadQuizzes();
      setToast({
        type: "success",
        message: `Quiz graded: ${result.correct_count}/${result.total_questions} (${result.score}%).`,
      });
    } catch (err) {
      setErrorMsg(extractApiError(err, "Failed to grade quiz."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteQuiz = async (e, id) => {
    e.stopPropagation();
    try {
      await emberApi.deleteQuiz(id);
      setQuizzes((prev) => prev.filter((q) => q.id !== id));
      if (activeQuiz?.id === id) {
        setActiveQuiz(null);
        setAttemptResult(null);
        setAnswers({});
      }
      setToast({ type: "success", message: "Quiz deleted." });
    } catch (err) {
      setToast({ type: "error", message: extractApiError(err, "Could not delete quiz.") });
    }
  };

  const handleRetake = () => {
    setAnswers({});
    setAttemptResult(null);
  };

  const setAnswer = (qid, value) => {
    setAnswers((prev) => ({ ...prev, [String(qid)]: value }));
  };

  const answeredCount = activeQuiz
    ? activeQuiz.questions.filter((q) => (answers[String(q.id)] || "").trim()).length
    : 0;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8 space-y-6">
      {/* Generator Card */}
      <form onSubmit={handleGenerate} className="ember-card rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>
              Quiz Generator
            </h2>
            <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
              Creates validated JSON assessments (MCQ, True/False, Short Answer) with automatic grading & explanations.
            </p>
          </div>
          <ModelPickerBar disabled={generating} />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Quiz topic (e.g., Data Structures Trees, Neural Networks, HTTP)..."
            className="md:col-span-4 rounded-lg px-3.5 py-2.5 text-sm ember-input"
          />

          <select
            value={questionType}
            onChange={(e) => setQuestionType(e.target.value)}
            className="md:col-span-2 rounded-lg px-3 py-2.5 text-xs ember-input"
            aria-label="Question type"
          >
            <option value="mixed">Mixed Types</option>
            <option value="mcq">Multiple Choice</option>
            <option value="true_false">True / False</option>
            <option value="short_answer">Short Answer</option>
          </select>

          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value)}
            className="md:col-span-2 rounded-lg px-3 py-2.5 text-xs ember-input"
            aria-label="Difficulty"
          >
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>

          <select
            value={questionCount}
            onChange={(e) => setQuestionCount(Number(e.target.value))}
            className="md:col-span-2 rounded-lg px-3 py-2.5 text-xs ember-input"
            aria-label="Question count"
          >
            <option value={3}>3 Questions</option>
            <option value={5}>5 Questions</option>
            <option value={8}>8 Questions</option>
            <option value={10}>10 Questions</option>
          </select>

          <button
            type="submit"
            disabled={!topic.trim() || generating}
            className="md:col-span-2 inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm ember-btn-primary"
          >
            {generating ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
            {generating ? "Creating..." : "Create"}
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

      {/* Main Split View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <aside className="lg:col-span-4 ember-card rounded-xl p-4 space-y-2 h-fit">
          <h3 className="text-xs font-semibold uppercase tracking-wider px-1" style={{ color: "var(--text-muted)" }}>
            Saved Quizzes ({quizzes.length})
          </h3>
          {loading ? (
            <p className="text-xs py-6 text-center" style={{ color: "var(--text-muted)" }}>
              Loading quizzes...
            </p>
          ) : quizzes.length === 0 ? (
            <p className="text-xs py-6 px-2 text-center" style={{ color: "var(--text-muted)" }}>
              Generated quizzes appear here. Every attempt is saved locally.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-[540px] overflow-y-auto pr-1">
              {quizzes.map((q) => {
                const active = activeQuiz?.id === q.id;
                return (
                  <div
                    key={q.id}
                    onClick={() => openQuiz(q.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === "Enter" && openQuiz(q.id)}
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
                        {q.title}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]" style={{ color: "var(--text-muted)" }}>
                        <span className="capitalize">{q.difficulty}</span>
                        <span>•</span>
                        <span>{q.question_count} Qs</span>
                        {q.best_score !== null && (
                          <>
                            <span>•</span>
                            <span style={{ color: "var(--status-ok)" }}>Best {q.best_score}%</span>
                          </>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteQuiz(e, q.id)}
                      className="opacity-60 lg:opacity-0 lg:group-hover:opacity-100 p-1 rounded shrink-0"
                      style={{ color: "var(--text-muted)" }}
                      aria-label="Delete quiz"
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
          {!activeQuiz ? (
            <div className="h-full flex flex-col items-center justify-center py-16 text-center space-y-2">
              <HelpCircle size={24} style={{ color: "var(--text-muted)" }} />
              <p className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                Select or generate a quiz
              </p>
              <p className="text-xs max-w-sm" style={{ color: "var(--text-secondary)" }}>
                Questions are strictly JSON-validated and scored automatically with detailed explanations.
              </p>
            </div>
          ) : attemptResult ? (
            <div className="space-y-5">
              <div
                className="flex flex-wrap items-center justify-between gap-4 pb-4"
                style={{ borderBottom: "1px solid var(--border-subtle)" }}
              >
                <div>
                  <h3 className="text-lg font-semibold" style={{ color: "var(--text-primary)" }}>
                    {activeQuiz.title} — Results
                  </h3>
                  <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
                    Scored {attemptResult.correct_count} out of {attemptResult.total_questions} questions correctly.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <StatusBadge
                    tone={attemptResult.score >= 70 ? "ok" : attemptResult.score >= 40 ? "warn" : "err"}
                    label={`${attemptResult.score}%`}
                    dot={false}
                  />
                  <button
                    type="button"
                    onClick={handleRetake}
                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium ember-btn-secondary"
                  >
                    <RotateCcw size={13} />
                    Retake
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                {attemptResult.results.map((res, idx) => (
                  <div
                    key={res.id}
                    className="rounded-lg p-4 space-y-2"
                    style={{
                      backgroundColor: "var(--bg-primary)",
                      border: `1px solid ${
                        res.is_correct ? "rgba(34, 197, 94, 0.3)" : "rgba(239, 68, 68, 0.3)"
                      }`,
                    }}
                  >
                    <div className="flex items-start gap-2.5">
                      {res.is_correct ? (
                        <CheckCircle2 size={16} className="shrink-0 mt-0.5" style={{ color: "var(--status-ok)" }} />
                      ) : (
                        <XCircle size={16} className="shrink-0 mt-0.5" style={{ color: "var(--status-err)" }} />
                      )}
                      <div className="space-y-1.5 flex-1">
                        <p className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                          Q{idx + 1}. {res.question}
                        </p>
                        <div className="text-xs space-y-0.5" style={{ color: "var(--text-secondary)" }}>
                          <div>
                            Your answer:{" "}
                            <strong style={{ color: res.is_correct ? "var(--status-ok)" : "var(--status-err)" }}>
                              {res.user_answer || "(blank)"}
                            </strong>
                          </div>
                          {!res.is_correct && (
                            <div>
                              Correct answer:{" "}
                              <strong style={{ color: "var(--status-ok)" }}>{res.correct_answer}</strong>
                            </div>
                          )}
                        </div>
                        <p className="text-xs leading-relaxed pt-1" style={{ color: "var(--text-muted)" }}>
                          {res.explanation}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div
                className="flex flex-wrap items-center justify-between gap-2 pb-3"
                style={{ borderBottom: "1px solid var(--border-subtle)" }}
              >
                <div>
                  <h3 className="text-lg font-semibold" style={{ color: "var(--text-primary)" }}>
                    {activeQuiz.title}
                  </h3>
                  <p className="text-xs mt-0.5 capitalize" style={{ color: "var(--text-muted)" }}>
                    {activeQuiz.difficulty} · {activeQuiz.question_count} questions · {answeredCount} answered
                  </p>
                </div>
                <StatusBadge tone="neutral" label={activeQuiz.model} dot={false} />
              </div>

              <div className="space-y-4">
                {activeQuiz.questions.map((q, idx) => {
                  const val = answers[String(q.id)] || "";
                  return (
                    <div
                      key={q.id}
                      className="rounded-lg p-4 space-y-3"
                      style={{
                        backgroundColor: "var(--bg-primary)",
                        border: "1px solid var(--border-subtle)",
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                          Q{idx + 1}. {q.question}
                        </p>
                        <span
                          className="shrink-0 rounded px-1.5 py-0.5 text-[10px] uppercase font-medium"
                          style={{
                            color: "var(--text-muted)",
                            backgroundColor: "var(--bg-secondary)",
                            border: "1px solid var(--border-subtle)",
                          }}
                        >
                          {q.type.replace("_", " ")}
                        </span>
                      </div>

                      {q.type === "short_answer" ? (
                        <input
                          type="text"
                          value={val}
                          onChange={(e) => setAnswer(q.id, e.target.value)}
                          placeholder="Type your concise answer..."
                          className="w-full rounded-lg px-3 py-2 text-sm ember-input"
                        />
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {q.options.map((opt) => {
                            const picked = val === opt;
                            return (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => setAnswer(q.id, opt)}
                                className="rounded-lg px-3.5 py-2.5 text-left text-xs sm:text-sm transition-colors"
                                style={{
                                  backgroundColor: picked ? "var(--accent-soft)" : "var(--bg-secondary)",
                                  border: `1px solid ${
                                    picked ? "var(--accent-border)" : "var(--border-subtle)"
                                  }`,
                                  color: picked ? "var(--accent-amber)" : "var(--text-primary)",
                                }}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm ember-btn-primary"
                >
                  {submitting && <Loader2 size={15} className="animate-spin" />}
                  Submit Quiz
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
