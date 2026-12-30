import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  BookMarked,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  FileText,
  Loader2,
  Send,
  Square,
  Trash2,
  Upload,
} from "lucide-react";
import { emberApi, extractApiError, streamDocumentAsk } from "../api/client";
import { PROVIDER_LABELS, useSystem } from "../context/SystemContext";
import ChatMessage from "../components/ChatMessage";
import EmberLogo from "../components/EmberLogo";
import ModelPickerBar from "../components/ModelPickerBar";
import StatusBadge from "../components/StatusBadge";
import Toast from "../components/Toast";

const DOC_STARTER_PROMPTS = [
  "Answer the questions or problems found in these documents.",
  "Summarize the key concepts covered in these documents.",
  "List the important definitions and explain each concisely.",
  "What are the main exam-relevant points or takeaways?",
];

function formatBytes(bytes) {
  if (!bytes || Number.isNaN(bytes)) return "—";
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}

function fileTypeColor(fileType) {
  const map = {
    pdf: { color: "#ef4444", bg: "rgba(239, 68, 68, 0.12)" },
    pptx: { color: "#f59e0b", bg: "rgba(245, 158, 11, 0.12)" },
    docx: { color: "#3b82f6", bg: "rgba(59, 130, 246, 0.12)" },
    txt: { color: "#a1a1aa", bg: "rgba(161, 161, 170, 0.12)" },
    md: { color: "#22c55e", bg: "rgba(34, 197, 94, 0.12)" },
  };
  return map[fileType] || map.txt;
}

function SourceCitations({ sources }) {
  const [expanded, setExpanded] = useState(false);
  if (!sources || sources.length === 0) return null;

  return (
    <div
      className="mt-2 ml-0 max-w-[85%] md:max-w-[78%] rounded-xl overflow-hidden"
      style={{
        backgroundColor: "var(--bg-secondary)",
        border: "1px solid var(--border-subtle)",
      }}
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full flex items-center justify-between gap-3 px-3.5 py-2 text-xs font-medium transition-colors"
        style={{ color: "var(--text-secondary)" }}
      >
        <span className="inline-flex items-center gap-2">
          <BookMarked size={13} style={{ color: "var(--accent-amber)" }} />
          {sources.length} source {sources.length === 1 ? "excerpt" : "excerpts"} cited
        </span>
        {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>

      {expanded && (
        <div
          className="px-3.5 pb-3 pt-1 space-y-2"
          style={{ borderTop: "1px solid var(--border-subtle)" }}
        >
          {sources.map((src, idx) => (
            <div
              key={`${src.document_id}-${src.chunk_index}-${idx}`}
              className="rounded-lg p-2.5 text-xs space-y-1"
              style={{
                backgroundColor: "var(--bg-primary)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium truncate" style={{ color: "var(--text-primary)" }}>
                  {src.filename} · {src.unit_label} {src.unit_number}
                </span>
                <span
                  className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium"
                  style={{
                    color: "var(--accent-amber)",
                    backgroundColor: "var(--accent-soft)",
                  }}
                >
                  {Math.round(src.score * 100)}% match
                </span>
              </div>
              <p className="leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                {src.excerpt}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Documents() {
  const {
    availableActiveModels,
    activeProvider,
    activeExecutionMode,
    activeRoute,
    aiSettings,
    selectedModel,
    setSelectedModel,
    loading: systemLoading,
  } = useSystem();
  const isCloudActive = Boolean(activeProvider && activeExecutionMode === "cloud");
  const activeProviderLabel = PROVIDER_LABELS[activeProvider] || activeProvider || "AI";
  const cloudDocsAllowed = Boolean(aiSettings?.allow_cloud_documents);
  const cloudBlocked = isCloudActive && !cloudDocsAllowed;
  const providerAvailable = Boolean(activeRoute?.available || availableActiveModels.length > 0);

  const [config, setConfig] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [selectedDocIds, setSelectedDocIds] = useState([]);
  const [docsLoading, setDocsLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState("");
  const [answerMode, setAnswerMode] = useState("hybrid");
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [toast, setToast] = useState(null);

  const fileInputRef = useRef(null);
  const abortRef = useRef(null);
  const scrollEndRef = useRef(null);

  const loadDocuments = useCallback(async () => {
    setDocsLoading(true);
    try {
      const [cfg, docs] = await Promise.all([
        emberApi.getDocumentConfig(),
        emberApi.getDocuments(),
      ]);
      setConfig(cfg);
      setDocuments(docs);
      setSelectedDocIds((prev) => prev.filter((id) => docs.some((d) => d.id === id)));
    } catch (err) {
      setErrorMsg(extractApiError(err, "Failed to load documents."));
    } finally {
      setDocsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isStreaming]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const handleUploadFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    setUploading(true);
    setErrorMsg(null);
    let successCount = 0;

    for (const file of files) {
      try {
        const created = await emberApi.uploadDocument(file);
        setDocuments((prev) => [created, ...prev]);
        successCount += 1;
        setToast({
          type: "success",
          message: `Indexed "${created.filename}" (${created.page_count} ${created.unit_label.toLowerCase()}${
            created.page_count === 1 ? "" : "s"
          }, ${created.chunk_count} chunks).`,
        });
      } catch (err) {
        const msg = extractApiError(err, `Failed to upload "${file.name}".`);
        setErrorMsg(msg);
        setToast({ type: "error", message: msg });
      }
    }

    if (successCount > 0) {
      try {
        const cfg = await emberApi.getDocumentConfig();
        setConfig(cfg);
      } catch {
        // Non-fatal config refresh error
      }
    }

    setUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleDeleteDoc = async (doc) => {
    try {
      await emberApi.deleteDocument(doc.id);
      setDocuments((prev) => prev.filter((d) => d.id !== doc.id));
      setSelectedDocIds((prev) => prev.filter((id) => id !== doc.id));
      setToast({ type: "success", message: `Removed "${doc.filename}".` });
      emberApi
        .getDocumentConfig()
        .then(setConfig)
        .catch(() => {});
    } catch (err) {
      setToast({ type: "error", message: extractApiError(err, "Failed to delete document.") });
    }
  };

  const toggleDocSelection = (id) => {
    setSelectedDocIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleStop = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
  };

  const handleAsk = async (promptOverride) => {
    const trimmed = (promptOverride ?? question).trim();
    if (!trimmed || isStreaming) return;

    if (!providerAvailable || !selectedModel) {
      setErrorMsg("Start Ollama or configure Google Gemini in AI Settings to ask questions.");
      return;
    }

    if (cloudBlocked) {
      setErrorMsg(
        "Cloud document processing is disabled. Enable it in AI Settings or switch to local Ollama."
      );
      return;
    }

    setErrorMsg(null);
    setQuestion("");
    setIsStreaming(true);

    const userId = `u-${Date.now()}`;
    const assistantId = `a-${Date.now()}`;

    setMessages((prev) => [
      ...prev,
      { id: userId, role: "user", content: trimmed },
      {
        id: assistantId,
        role: "assistant",
        content: "",
        model: selectedModel,
        provider: activeProvider || "ollama",
        sources: [],
      },
    ]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await streamDocumentAsk({
        payload: {
          question: trimmed,
          model: selectedModel,
          provider: activeProvider || null,
          document_ids: selectedDocIds.length > 0 ? selectedDocIds : null,
          answer_mode: answerMode,
          top_k: 5,
          temperature: answerMode === "hybrid" ? 0.5 : 0.3,
        },
        signal: controller.signal,
        onSources: (event) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    sources: event.sources || [],
                    answerMode: event.answer_mode || answerMode,
                    usedGeneralKnowledge: Boolean(event.used_general_knowledge),
                  }
                : m
            )
          );
        },
        onToken: (chunk) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, content: m.content + chunk } : m
            )
          );
        },
        onDone: (event) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    content: event.answer ?? m.content,
                    sources: event.sources ?? m.sources,
                  }
                : m
            )
          );
        },
        onError: (errText) => {
          setErrorMsg(errText);
          setMessages((prev) => prev.filter((m) => m.id !== assistantId));
        },
      });
    } catch (err) {
      if (err?.name === "AbortError") {
        setToast({ type: "info", message: "Generation stopped." });
      } else {
        setErrorMsg(extractApiError(err, "Failed to query documents."));
        setMessages((prev) => prev.filter((m) => m.id !== assistantId));
      }
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleAsk();
    }
  };

  const scopeLabel =
    selectedDocIds.length > 0
      ? `Searching ${selectedDocIds.length} selected ${
          selectedDocIds.length === 1 ? "file" : "files"
        }`
      : documents.length > 0
      ? `Searching all ${documents.length} ${documents.length === 1 ? "file" : "files"}`
      : "No files uploaded";

  return (
    <div className="flex flex-col lg:flex-row h-[calc(100vh-4rem)] w-full overflow-hidden">
      {/* Left Library Panel */}
      <aside
        className="w-full lg:w-[340px] shrink-0 flex flex-col max-h-[42vh] lg:max-h-full overflow-hidden"
        style={{
          backgroundColor: "var(--bg-secondary)",
          borderRight: "1px solid var(--border-subtle)",
          borderBottom: "1px solid var(--border-subtle)",
        }}
      >
        {/* Upload Zone */}
        <div
          className="p-4 space-y-3 shrink-0"
          style={{ borderBottom: "1px solid var(--border-subtle)" }}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
              Document Library
            </h2>
            {config && (
              <StatusBadge
                tone={config.embedding_available ? "ok" : "warn"}
                label={
                  config.embedding_available
                    ? config.embedding_model || "Embeddings ready"
                    : "No embed model"
                }
              />
            )}
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              handleUploadFiles(e.dataTransfer.files);
            }}
            onClick={() => !uploading && fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if ((e.key === "Enter" || e.key === " ") && !uploading) {
                fileInputRef.current?.click();
              }
            }}
            className="rounded-xl p-4 text-center cursor-pointer transition-colors space-y-2"
            style={{
              backgroundColor: dragActive ? "var(--accent-soft)" : "var(--bg-primary)",
              border: `1.5px dashed ${
                dragActive ? "var(--accent-amber)" : "var(--border-strong)"
              }`,
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.pptx,.docx,.txt,.md"
              className="hidden"
              onChange={(e) => handleUploadFiles(e.target.files)}
            />
            {uploading ? (
              <div className="flex flex-col items-center gap-2 py-1">
                <Loader2
                  size={20}
                  className="animate-spin"
                  style={{ color: "var(--accent-amber)" }}
                />
                <span className="text-xs font-medium" style={{ color: "var(--text-primary)" }}>
                  Extracting & indexing locally...
                </span>
              </div>
            ) : (
              <>
                <Upload
                  size={18}
                  className="mx-auto"
                  style={{ color: "var(--accent-amber)" }}
                />
                <p className="text-xs font-medium" style={{ color: "var(--text-primary)" }}>
                  Drop files here or click to upload
                </p>
                <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                  PDF, PPTX, DOCX, TXT, MD · Max {config?.max_file_size_mb ?? 25} MB
                </p>
              </>
            )}
          </div>

          {config && !config.embedding_available && (
            <p className="text-[11px] leading-snug" style={{ color: "var(--status-warn)" }}>
              {config.embedding_error}
            </p>
          )}
        </div>

        {/* Document List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {docsLoading ? (
            <p className="text-xs py-6 text-center" style={{ color: "var(--text-muted)" }}>
              Loading documents...
            </p>
          ) : documents.length === 0 ? (
            <div className="py-8 px-4 text-center space-y-2">
              <FileText size={20} className="mx-auto" style={{ color: "var(--text-muted)" }} />
              <p className="text-xs font-medium" style={{ color: "var(--text-primary)" }}>
                No documents uploaded yet
              </p>
              <p className="text-[11px] leading-relaxed" style={{ color: "var(--text-muted)" }}>
                Upload lecture slides, textbook chapters, or notes to ask cited questions locally.
              </p>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between px-1 pb-1 text-[11px]">
                <span style={{ color: "var(--text-muted)" }}>
                  {documents.length} indexed · {config?.total_indexed_chunks ?? 0} chunks
                </span>
                {selectedDocIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedDocIds([])}
                    className="font-medium"
                    style={{ color: "var(--accent-amber)" }}
                  >
                    Clear filter
                  </button>
                )}
              </div>

              {documents.map((doc) => {
                const badge = fileTypeColor(doc.file_type);
                const checked = selectedDocIds.includes(doc.id);
                return (
                  <div
                    key={doc.id}
                    onClick={() => toggleDocSelection(doc.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === "Enter" && toggleDocSelection(doc.id)}
                    className="group flex items-start gap-2.5 rounded-lg p-3 cursor-pointer transition-colors"
                    style={{
                      backgroundColor: checked ? "var(--accent-soft)" : "var(--bg-primary)",
                      border: `1px solid ${
                        checked ? "var(--accent-border)" : "var(--border-subtle)"
                      }`,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {}}
                      className="mt-1 accent-amber-500 shrink-0 pointer-events-none"
                      aria-label={`Select ${doc.filename}`}
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div
                        className="text-xs font-medium truncate"
                        style={{ color: "var(--text-primary)" }}
                        title={doc.filename}
                      >
                        {doc.filename}
                      </div>
                      <div
                        className="flex flex-wrap items-center gap-1.5 text-[10px]"
                        style={{ color: "var(--text-muted)" }}
                      >
                        <span
                          className="rounded px-1.5 py-0.5 font-semibold uppercase"
                          style={{ color: badge.color, backgroundColor: badge.bg }}
                        >
                          {doc.file_type}
                        </span>
                        <span>
                          {doc.page_count} {doc.unit_label.toLowerCase()}
                          {doc.page_count === 1 ? "" : "s"}
                        </span>
                        <span>•</span>
                        <span>{doc.chunk_count} chunks</span>
                        <span>•</span>
                        <span>{formatBytes(doc.file_size_bytes)}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteDoc(doc);
                      }}
                      className="opacity-70 lg:opacity-0 lg:group-hover:opacity-100 rounded p-1 transition-opacity shrink-0"
                      style={{ color: "var(--text-muted)" }}
                      title={`Delete ${doc.filename}`}
                      aria-label={`Delete ${doc.filename}`}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })}
            </>
          )}
        </div>
      </aside>

      {/* Right Q&A Pane */}
      <div className="flex flex-1 flex-col min-w-0 h-full">
        {/* Toolbar */}
        <div
          className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 shrink-0"
          style={{
            backgroundColor: "var(--bg-primary)",
            borderBottom: "1px solid var(--border-subtle)",
          }}
        >
          <div className="flex items-center gap-2.5 flex-wrap">
            <ModelPickerBar disabled={isStreaming} />

            <label className="flex items-center gap-2 text-xs" style={{ color: "var(--text-secondary)" }}>
              <span className="hidden sm:inline">Mode</span>
              <select
                value={answerMode}
                onChange={(e) => setAnswerMode(e.target.value)}
                disabled={isStreaming}
                className="rounded-lg px-2.5 py-1.5 text-xs ember-input"
                aria-label="Select document answer mode"
              >
                <option value="hybrid">Doc + AI Knowledge</option>
                <option value="strict">Document Only</option>
              </select>
            </label>

            <span
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium"
              style={{
                backgroundColor: "var(--bg-secondary)",
                border: "1px solid var(--border-subtle)",
                color: selectedDocIds.length > 0 ? "var(--accent-amber)" : "var(--text-secondary)",
              }}
            >
              <CheckSquare size={12} />
              {scopeLabel}
            </span>
          </div>

          <span
            className="text-[11px]"
            style={{ color: isCloudActive ? "var(--accent-amber)" : "var(--text-muted)" }}
          >
            {isCloudActive
              ? cloudDocsAllowed
                ? `Answer via ${activeProviderLabel} (cloud consent on)`
                : "Cloud blocked — enable consent in AI Settings"
              : "100% local · ChromaDB + Ollama"}
          </span>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
          <div className="mx-auto max-w-3xl space-y-4">
            {messages.length === 0 ? (
              <div className="py-8 sm:py-14 text-center space-y-6">
                <div className="flex justify-center">
                  <EmberLogo size={40} />
                </div>
                <div className="space-y-2 max-w-lg mx-auto">
                  <h2
                    className="text-xl sm:text-2xl font-semibold tracking-tight"
                    style={{ color: "var(--text-primary)" }}
                  >
                    Ask questions about your study files
                  </h2>
                  <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                    {answerMode === "hybrid"
                      ? "EMBER retrieves relevant excerpts (including questions or exercises) from your files, cites page/slide numbers, and uses its own AI knowledge to solve and explain beyond the text."
                      : "EMBER answers strictly from retrieved excerpts with exact page or slide citations. If it isn't in your files, EMBER will tell you."}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-w-2xl mx-auto">
                  {DOC_STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => handleAsk(prompt)}
                      disabled={isStreaming || documents.length === 0 || !providerAvailable || cloudBlocked}
                      className="rounded-xl px-4 py-3 text-left text-xs sm:text-sm disabled:opacity-45 ember-btn-secondary"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg, idx) => (
                <div key={msg.id ?? idx}>
                  <ChatMessage
                    message={msg}
                    isStreaming={
                      isStreaming && idx === messages.length - 1 && msg.role === "assistant"
                    }
                  />
                  {msg.role === "assistant" && msg.sources?.length > 0 && (
                    <SourceCitations sources={msg.sources} />
                  )}
                  {msg.role === "assistant" &&
                    msg.answerMode === "hybrid" &&
                    !isStreaming &&
                    (!msg.sources || msg.sources.length === 0) &&
                    msg.content && (
                      <p
                        className="mt-1.5 text-[11px]"
                        style={{ color: "var(--text-muted)" }}
                      >
                        Answered using AI knowledge — no direct excerpt matched in the selected documents.
                      </p>
                    )}
                </div>
              ))
            )}

            {errorMsg && (
              <div
                className="flex items-start gap-2.5 rounded-xl px-4 py-3 text-xs sm:text-sm"
                style={{
                  backgroundColor: "var(--status-err-bg)",
                  border: "1px solid rgba(239, 68, 68, 0.28)",
                  color: "var(--text-primary)",
                }}
                role="alert"
              >
                <AlertCircle
                  size={16}
                  className="shrink-0 mt-0.5"
                  style={{ color: "var(--status-err)" }}
                />
                <span>{errorMsg}</span>
              </div>
            )}

            <div ref={scrollEndRef} />
          </div>
        </div>

        {/* Composer */}
        <div
          className="px-4 py-3 sm:px-6 shrink-0"
          style={{
            backgroundColor: "var(--bg-secondary)",
            borderTop: "1px solid var(--border-subtle)",
          }}
        >
          <div className="mx-auto max-w-3xl">
            <div
              className="flex items-end gap-2 rounded-xl p-2"
              style={{
                backgroundColor: "var(--bg-input)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              <textarea
                rows={1}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                  documents.length > 0
                    ? "Ask a question grounded in your uploaded documents..."
                    : "Upload a PDF, PPTX, DOCX, or text file on the left to get started..."
                }
                disabled={isStreaming}
                className="flex-1 resize-none bg-transparent px-2.5 py-2 text-sm focus:outline-none max-h-40"
                style={{ color: "var(--text-primary)" }}
              />

              {isStreaming ? (
                <button
                  type="button"
                  onClick={handleStop}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg shrink-0 ember-btn-secondary"
                  title="Stop generation"
                  aria-label="Stop generation"
                >
                  <Square size={14} fill="currentColor" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleAsk()}
                  disabled={!question.trim() || !providerAvailable || !selectedModel || cloudBlocked}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg shrink-0 ember-btn-primary"
                  title="Ask documents"
                  aria-label="Ask documents"
                >
                  <Send size={15} />
                </button>
              )}
            </div>
            <div
              className="mt-1.5 flex items-center justify-between text-[11px] px-1"
              style={{ color: "var(--text-muted)" }}
            >
              <span>Checkboxes on the left limit search to specific documents.</span>
              <span>
                {cloudBlocked ? (
                  <Link to="/settings" style={{ color: "var(--accent-amber)" }}>
                    Review cloud consent in AI Settings
                  </Link>
                ) : isCloudActive ? (
                  "Cloud consent enabled for excerpts."
                ) : (
                  "Documents never leave your machine."
                )}
              </span>
            </div>
          </div>
        </div>
      </div>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
