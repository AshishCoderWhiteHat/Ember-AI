import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  MessageSquarePlus,
  Send,
  Square,
  Trash2,
  History,
  X,
} from "lucide-react";
import { emberApi, extractApiError, streamTutorChat } from "../api/client";
import { PROVIDER_LABELS, useSystem } from "../context/SystemContext";
import ChatMessage from "../components/ChatMessage";
import ModelPickerBar from "../components/ModelPickerBar";
import Toast from "../components/Toast";
import EmberLogo from "../components/EmberLogo";

const STARTER_PROMPTS = [
  "Explain backpropagation step by step with a simple example.",
  "What is the difference between a process and a thread?",
  "Teach me Big-O notation like I'm a beginner.",
  "Compare SQL and NoSQL databases with trade-offs.",
];

export default function AiTutor() {
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    availableActiveModels,
    activeProvider,
    activeExecutionMode,
    activeRoute,
    selectedModel,
    setSelectedModel,
    studyModes,
    loading: systemLoading,
  } = useSystem();
  const isCloudActive = Boolean(activeProvider && activeExecutionMode === "cloud");
  const activeProviderLabel = PROVIDER_LABELS[activeProvider] || activeProvider || "AI";
  const providerAvailable = Boolean(activeRoute?.available || availableActiveModels.length > 0);

  const [conversations, setConversations] = useState([]);
  const [activeConversationId, setActiveConversationId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [studyMode, setStudyMode] = useState("standard");
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [chatError, setChatError] = useState(null);
  const [toast, setToast] = useState(null);

  const abortRef = useRef(null);
  const scrollEndRef = useRef(null);
  const textareaRef = useRef(null);

  const loadConversations = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const data = await emberApi.getConversations();
      setConversations(data);
    } catch (err) {
      setToast({ type: "error", message: extractApiError(err, "Failed to load conversations.") });
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  const openConversation = useCallback(async (id) => {
    if (!id) return;
    setChatError(null);
    try {
      const detail = await emberApi.getConversation(id);
      setActiveConversationId(detail.id);
      setMessages(detail.messages || []);
      if (detail.study_mode) setStudyMode(detail.study_mode);
      if (detail.model && availableActiveModels.some((m) => m.name === detail.model)) {
        setSelectedModel(detail.model);
      }
      setSearchParams({ c: String(detail.id) }, { replace: true });
      setShowHistoryDrawer(false);
    } catch (err) {
      setToast({ type: "error", message: extractApiError(err, "Could not open conversation.") });
    }
  }, [availableActiveModels, setSelectedModel, setSearchParams]);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    const queryConvId = Number(searchParams.get("c"));
    if (queryConvId && queryConvId !== activeConversationId && !isStreaming) {
      openConversation(queryConvId);
    }
  }, [searchParams, activeConversationId, isStreaming, openConversation]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isStreaming]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleNewChat = () => {
    if (isStreaming) {
      abortRef.current?.abort();
      setIsStreaming(false);
    }
    setActiveConversationId(null);
    setMessages([]);
    setChatError(null);
    setSearchParams({}, { replace: true });
    setShowHistoryDrawer(false);
    textareaRef.current?.focus();
  };

  const handleDeleteConversation = async (e, id) => {
    e.stopPropagation();
    try {
      await emberApi.deleteConversation(id);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConversationId === id) {
        handleNewChat();
      }
      setToast({ type: "success", message: "Conversation deleted." });
    } catch (err) {
      setToast({ type: "error", message: extractApiError(err, "Failed to delete conversation.") });
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
  };

  const handleSend = async (promptOverride) => {
    const trimmed = (promptOverride ?? input).trim();
    if (!trimmed || isStreaming) return;

    if (!providerAvailable || !selectedModel) {
      setChatError(
        activeRoute?.reason ||
          "No AI provider model is active. Start Ollama or configure Gemini in AI Settings."
      );
      return;
    }

    setChatError(null);
    setInput("");
    setIsStreaming(true);

    const tempUserId = `temp-user-${Date.now()}`;
    const tempAssistantId = `temp-assistant-${Date.now()}`;

    setMessages((prev) => [
      ...prev,
      {
        id: tempUserId,
        role: "user",
        content: trimmed,
        model: selectedModel,
        provider: activeProvider || "ollama",
      },
      {
        id: tempAssistantId,
        role: "assistant",
        content: "",
        model: selectedModel,
        provider: activeProvider || "ollama",
      },
    ]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      let resolvedConversationId = activeConversationId;

      await streamTutorChat({
        payload: {
          message: trimmed,
          conversation_id: activeConversationId,
          model: selectedModel,
          provider: activeProvider || null,
          study_mode: studyMode,
          temperature: 0.7,
        },
        signal: controller.signal,
        onMeta: (event) => {
          resolvedConversationId = event.conversation_id;
          setActiveConversationId(event.conversation_id);
          setSearchParams({ c: String(event.conversation_id) }, { replace: true });
          setMessages((prev) =>
            prev.map((m) => (m.id === tempUserId ? event.user_message : m))
          );
        },
        onToken: (chunk) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAssistantId ? { ...m, content: m.content + chunk } : m
            )
          );
        },
        onDone: (event) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAssistantId ? event.assistant_message : m
            )
          );
        },
        onError: (errMsg) => {
          setChatError(errMsg);
          setMessages((prev) => prev.filter((m) => m.id !== tempAssistantId));
        },
      });

      if (resolvedConversationId) {
        loadConversations();
      }
    } catch (err) {
      if (err?.name === "AbortError") {
        setToast({ type: "info", message: "Generation stopped." });
      } else {
        setChatError(extractApiError(err, "Failed to receive response from Ollama."));
        setMessages((prev) => prev.filter((m) => m.id !== tempAssistantId));
      }
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const modeList = studyModes.length
    ? studyModes
    : [{ id: "standard", label: "Standard", description: "Clear, balanced explanation." }];

  const historyPanel = (
    <div
      className="flex h-full flex-col w-72 shrink-0"
      style={{
        backgroundColor: "var(--bg-secondary)",
        borderRight: "1px solid var(--border-subtle)",
      }}
    >
      <div
        className="flex items-center justify-between gap-2 px-3.5 py-3 shrink-0"
        style={{ borderBottom: "1px solid var(--border-subtle)" }}
      >
        <button
          type="button"
          onClick={handleNewChat}
          className="flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold ember-btn-primary"
        >
          <MessageSquarePlus size={14} />
          New Chat
        </button>
        <button
          type="button"
          onClick={() => setShowHistoryDrawer(false)}
          className="inline-flex md:hidden rounded-lg p-2 ember-btn-secondary"
          aria-label="Close conversation history"
        >
          <X size={15} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
        {historyLoading ? (
          <p className="px-2 py-4 text-xs text-center" style={{ color: "var(--text-muted)" }}>
            Loading conversations...
          </p>
        ) : conversations.length === 0 ? (
          <p className="px-3 py-6 text-xs text-center leading-relaxed" style={{ color: "var(--text-muted)" }}>
            Your study conversations will appear here and persist locally in SQLite.
          </p>
        ) : (
          conversations.map((conv) => {
            const isActive = conv.id === activeConversationId;
            return (
              <div
                key={conv.id}
                onClick={() => openConversation(conv.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === "Enter" && openConversation(conv.id)}
                className="group flex items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left cursor-pointer transition-colors"
                style={{
                  backgroundColor: isActive ? "var(--accent-soft)" : "transparent",
                  border: `1px solid ${isActive ? "var(--accent-border)" : "transparent"}`,
                }}
              >
                <div className="min-w-0 flex-1">
                  <div
                    className="text-xs font-medium truncate"
                    style={{
                      color: isActive ? "var(--accent-amber)" : "var(--text-primary)",
                    }}
                  >
                    {conv.title}
                  </div>
                  <div className="mt-0.5 text-[10px] truncate" style={{ color: "var(--text-muted)" }}>
                    {conv.model} · {conv.message_count} msgs
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => handleDeleteConversation(e, conv.id)}
                  className="opacity-0 group-hover:opacity-100 rounded p-1 transition-opacity hover:opacity-100"
                  style={{ color: "var(--text-muted)" }}
                  title="Delete conversation"
                  aria-label="Delete conversation"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <div className="relative flex h-[calc(100vh-4rem)] w-full overflow-hidden">
      {/* Desktop Conversation Sidebar */}
      <div className="hidden md:block h-full">{historyPanel}</div>

      {/* Mobile Drawer */}
      {showHistoryDrawer && (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setShowHistoryDrawer(false)}
          />
          <div className="relative z-50 h-full">{historyPanel}</div>
        </div>
      )}

      {/* Main Chat Pane */}
      <div className="flex flex-1 flex-col min-w-0 h-full">
        {/* Controls Toolbar */}
        <div
          className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 shrink-0"
          style={{
            backgroundColor: "var(--bg-primary)",
            borderBottom: "1px solid var(--border-subtle)",
          }}
        >
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowHistoryDrawer(true)}
              className="inline-flex md:hidden items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs ember-btn-secondary"
            >
              <History size={14} />
              History
            </button>

            <ModelPickerBar disabled={isStreaming} />

            <label className="flex items-center gap-2 text-xs" style={{ color: "var(--text-secondary)" }}>
              <span className="hidden sm:inline">Mode</span>
              <select
                value={studyMode}
                onChange={(e) => setStudyMode(e.target.value)}
                disabled={isStreaming}
                className="rounded-lg px-2.5 py-1.5 text-xs ember-input"
                aria-label="Select explanation mode"
              >
                {modeList.map((mode) => (
                  <option key={mode.id} value={mode.id}>
                    {mode.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <span
            className="text-[11px]"
            style={{ color: isCloudActive ? "var(--accent-amber)" : "var(--text-muted)" }}
          >
            {isCloudActive
              ? `Processed in cloud via ${activeProviderLabel}`
              : "Processed locally via Ollama"}
          </span>
        </div>

        {/* Message List */}
        <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
          <div className="mx-auto max-w-3xl space-y-4">
            {messages.length === 0 ? (
              <div className="py-10 sm:py-16 text-center space-y-6">
                <div className="flex justify-center">
                  <EmberLogo size={42} />
                </div>
                <div className="space-y-2 max-w-lg mx-auto">
                  <h2
                    className="text-xl sm:text-2xl font-semibold tracking-tight"
                    style={{ color: "var(--text-primary)" }}
                  >
                    What would you like to understand today?
                  </h2>
                  <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                    Choose an explanation mode above and ask any academic question. Responses stream
                    directly from your local Ollama model.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-w-2xl mx-auto pt-2">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => handleSend(prompt)}
                      disabled={isStreaming || !providerAvailable || !selectedModel}
                      className="rounded-xl px-4 py-3 text-left text-xs sm:text-sm transition-colors disabled:opacity-50 ember-btn-secondary"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg, idx) => (
                <ChatMessage
                  key={msg.id ?? idx}
                  message={msg}
                  isStreaming={isStreaming && idx === messages.length - 1 && msg.role === "assistant"}
                />
              ))
            )}

            {chatError && (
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
                <span>{chatError}</span>
              </div>
            )}

            <div ref={scrollEndRef} />
          </div>
        </div>

        {/* Input Composer */}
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
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                  providerAvailable
                    ? `Ask a study question via ${isCloudActive ? activeProviderLabel : "Ollama"}... (Enter to send)`
                    : "Start Ollama or configure Gemini/Groq/OpenRouter in AI Settings..."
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
                  onClick={() => handleSend()}
                  disabled={!input.trim() || !providerAvailable || !selectedModel}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg shrink-0 ember-btn-primary"
                  title="Send message"
                  aria-label="Send message"
                >
                  <Send size={15} />
                </button>
              )}
            </div>
            <div
              className="mt-1.5 flex items-center justify-between text-[11px] px-1"
              style={{ color: "var(--text-muted)" }}
            >
              <span>
                Mode:{" "}
                <strong style={{ color: "var(--text-secondary)" }}>
                  {modeList.find((m) => m.id === studyMode)?.label || "Standard"}
                </strong>
              </span>
              <span>
                {isCloudActive
                  ? `Cloud mode active — chats are sent to ${activeProviderLabel}.`
                  : "Local mode active — chats stay on your machine."}
              </span>
            </div>
          </div>
        </div>
      </div>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
