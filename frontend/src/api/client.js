import axios from "axios";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const API_V1 = `${API_BASE}/api/v1`;

export const apiClient = axios.create({
  baseURL: API_V1,
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
  },
});

export function extractApiError(error, fallback = "Unable to complete request.") {
  if (error?.response?.data?.detail) {
    return typeof error.response.data.detail === "string"
      ? error.response.data.detail
      : JSON.stringify(error.response.data.detail);
  }
  if (error?.message === "Network Error") {
    return "Cannot reach the EMBER backend API. Ensure FastAPI is running on http://127.0.0.1:8000.";
  }
  return error?.message || fallback;
}

export const emberApi = {
  getHealth: () => apiClient.get("/health").then((r) => r.data),
  getOllamaStatus: () => apiClient.get("/ollama/status").then((r) => r.data),
  getOllamaModels: () => apiClient.get("/ollama/models").then((r) => r.data),
  getDashboardStats: () => apiClient.get("/dashboard/stats").then((r) => r.data),
  getStudyModes: () => apiClient.get("/chat/modes").then((r) => r.data),
  getConversations: () => apiClient.get("/conversations").then((r) => r.data),
  getConversation: (id) => apiClient.get(`/conversations/${id}`).then((r) => r.data),
  deleteConversation: (id) => apiClient.delete(`/conversations/${id}`),
  getDocumentConfig: () => apiClient.get("/documents/config").then((r) => r.data),
  getDocuments: () => apiClient.get("/documents").then((r) => r.data),
  uploadDocument: (file) => {
    const formData = new FormData();
    formData.append("file", file);
    return apiClient
      .post("/documents/upload", formData, {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 180000,
      })
      .then((r) => r.data);
  },
  deleteDocument: (id) => apiClient.delete(`/documents/${id}`),
  getHardware: () => apiClient.get("/hardware").then((r) => r.data),
  getHardwareRecommendations: () =>
    apiClient.get("/hardware/recommendations").then((r) => r.data),
  getLiveMonitoring: () =>
    apiClient.get("/system/monitoring", { timeout: 6000 }).then((r) => r.data),
  getAISettings: () => apiClient.get("/settings/ai", { timeout: 25000 }).then((r) => r.data),
  updateAISettings: (payload) =>
    apiClient.put("/settings/ai", payload, { timeout: 25000 }).then((r) => r.data),
  testGeminiConnection: (apiKey) =>
    apiClient
      .post("/settings/gemini/test", { api_key: apiKey || null }, { timeout: 25000 })
      .then((r) => r.data),
  testGroqConnection: (apiKey) =>
    apiClient
      .post("/settings/groq/test", { api_key: apiKey || null }, { timeout: 25000 })
      .then((r) => r.data),
  testOpenRouterConnection: (apiKey) =>
    apiClient
      .post("/settings/openrouter/test", { api_key: apiKey || null }, { timeout: 25000 })
      .then((r) => r.data),
  // Free Utilities (Open-Meteo Weather & Study Quote)
  getWeather: (city) =>
    apiClient
      .get("/utilities/weather", { params: city ? { city } : undefined, timeout: 10000 })
      .then((r) => r.data),
  getStudyQuote: (refresh = false) =>
    apiClient
      .get("/utilities/quote", { params: refresh ? { refresh: true } : undefined, timeout: 8000 })
      .then((r) => r.data),
  // Study Tools (Phase 5)
  getNotes: () => apiClient.get("/study/notes").then((r) => r.data),
  generateNote: (payload) =>
    apiClient.post("/study/notes", payload, { timeout: 180000 }).then((r) => r.data),
  deleteNote: (id) => apiClient.delete(`/study/notes/${id}`),
  getSummaries: () => apiClient.get("/study/summaries").then((r) => r.data),
  generateSummary: (payload) =>
    apiClient.post("/study/summaries", payload, { timeout: 180000 }).then((r) => r.data),
  deleteSummary: (id) => apiClient.delete(`/study/summaries/${id}`),
  getQuizzes: () => apiClient.get("/study/quizzes").then((r) => r.data),
  getQuiz: (id) => apiClient.get(`/study/quizzes/${id}`).then((r) => r.data),
  generateQuiz: (payload) =>
    apiClient.post("/study/quizzes", payload, { timeout: 180000 }).then((r) => r.data),
  submitQuiz: (id, answers) =>
    apiClient.post(`/study/quizzes/${id}/submit`, { answers }).then((r) => r.data),
  deleteQuiz: (id) => apiClient.delete(`/study/quizzes/${id}`),
  getFlashcardDecks: () => apiClient.get("/study/flashcards/decks").then((r) => r.data),
  getFlashcardDeck: (id) => apiClient.get(`/study/flashcards/decks/${id}`).then((r) => r.data),
  generateFlashcardDeck: (payload) =>
    apiClient.post("/study/flashcards/decks", payload, { timeout: 180000 }).then((r) => r.data),
  updateFlashcardStatus: (cardId, status) =>
    apiClient.patch(`/study/flashcards/${cardId}`, { status }).then((r) => r.data),
  deleteFlashcardDeck: (id) => apiClient.delete(`/study/flashcards/decks/${id}`),
  // Study Analytics (Phase 6)
  getAnalyticsOverview: (days = 14) =>
    apiClient.get("/analytics/overview", { params: { days } }).then((r) => r.data),
};

/**
 * Streams Server-Sent Events (SSE) from POST /api/v1/documents/ask/stream using fetch.
 */
export async function streamDocumentAsk({
  payload,
  signal,
  onSources,
  onToken,
  onDone,
  onError,
}) {
  const response = await fetch(`${API_V1}/documents/ask/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const data = await response.json();
      if (data?.detail) message = data.detail;
    } catch {
      // Keep HTTP status fallback
    }
    throw new Error(message);
  }

  if (!response.body) {
    throw new Error("Streaming response body is unavailable in this browser.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split("\n\n");
    buffer = frames.pop() ?? "";

    for (const frame of frames) {
      const lines = frame.split("\n");
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const jsonText = line.slice(5).trim();
        if (!jsonText) continue;

        let event;
        try {
          event = JSON.parse(jsonText);
        } catch {
          continue;
        }

        if (event.type === "sources" && onSources) onSources(event);
        else if (event.type === "token" && onToken) onToken(event.content);
        else if (event.type === "done" && onDone) onDone(event);
        else if (event.type === "error" && onError) onError(event.error || "Streaming error.");
      }
    }
  }
}

/**
 * Streams Server-Sent Events (SSE) from POST /api/v1/chat/stream using fetch.
 */
export async function streamTutorChat({
  payload,
  signal,
  onMeta,
  onToken,
  onDone,
  onError,
}) {
  const response = await fetch(`${API_V1}/chat/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const data = await response.json();
      if (data?.detail) message = data.detail;
    } catch {
      // Keep HTTP status fallback
    }
    throw new Error(message);
  }

  if (!response.body) {
    throw new Error("Streaming response body is unavailable in this browser.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split("\n\n");
    buffer = frames.pop() ?? "";

    for (const frame of frames) {
      const lines = frame.split("\n");
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const jsonText = line.slice(5).trim();
        if (!jsonText) continue;

        let event;
        try {
          event = JSON.parse(jsonText);
        } catch {
          continue;
        }

        if (event.type === "meta" && onMeta) onMeta(event);
        else if (event.type === "token" && onToken) onToken(event.content);
        else if (event.type === "done" && onDone) onDone(event);
        else if (event.type === "error" && onError) onError(event.error || "Streaming error.");
      }
    }
  }
}
