import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { emberApi, extractApiError } from "../api/client";
import { fetchBrowserWeather } from "../api/weatherClient";

const SystemContext = createContext(null);

export const PROVIDER_LABELS = {
  ollama: "Ollama",
  gemini: "Gemini",
  groq: "Groq",
  openrouter: "OpenRouter",
};

export function SystemProvider({ children }) {
  const [health, setHealth] = useState(null);
  const [modelsData, setModelsData] = useState({
    available: false,
    models: [],
    default_model: null,
    base_url: "",
    error: null,
  });
  const [aiSettings, setAiSettings] = useState(null);
  const [weather, setWeather] = useState(null);
  const [weatherLoading, setWeatherLoading] = useState(false);

  const [selectedProvider, setSelectedProviderState] = useState(() => {
    try {
      return localStorage.getItem("ember-selected-provider") || "";
    } catch {
      return "";
    }
  });
  const [selectedModel, setSelectedModel] = useState(() => {
    try {
      return localStorage.getItem("ember-selected-model") || "";
    } catch {
      return "";
    }
  });

  const [studyModes, setStudyModes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [apiError, setApiError] = useState(null);
  const [lastCheckedAt, setLastCheckedAt] = useState(null);

  const chatModels = useMemo(
    () => (modelsData.models || []).filter((m) => !m.is_embedding_model),
    [modelsData.models]
  );
  const embeddingModels = useMemo(
    () => (modelsData.models || []).filter((m) => m.is_embedding_model),
    [modelsData.models]
  );

  const buildProviderOptions = useCallback((settingsRes, modelsRes) => {
    const ollamaChat = (modelsRes?.models || []).filter((m) => !m.is_embedding_model);
    return [
      {
        id: "ollama",
        label: "Ollama (Offline)",
        shortLabel: "Ollama",
        executionMode: "local",
        available: Boolean(modelsRes?.available && ollamaChat.length > 0),
        configured: true,
        defaultModel:
          settingsRes?.ollama_model || modelsRes?.default_model || ollamaChat[0]?.name || "",
        models: ollamaChat.map((m) => ({ name: m.name, label: m.name })),
      },
      {
        id: "gemini",
        label: "Gemini (Cloud)",
        shortLabel: "Gemini",
        executionMode: "cloud",
        available: Boolean(settingsRes?.gemini_status?.available),
        configured: Boolean(settingsRes?.gemini_configured),
        defaultModel:
          settingsRes?.gemini_model || settingsRes?.gemini_models?.[0]?.name || "",
        models: (settingsRes?.gemini_models || []).map((m) => ({
          name: m.name,
          label: m.display_name || m.name,
        })),
      },
      {
        id: "groq",
        label: "Groq (Cloud)",
        shortLabel: "Groq",
        executionMode: "cloud",
        available: Boolean(settingsRes?.groq_status?.available),
        configured: Boolean(settingsRes?.groq_configured),
        defaultModel: settingsRes?.groq_model || settingsRes?.groq_models?.[0]?.name || "",
        models: (settingsRes?.groq_models || []).map((m) => ({
          name: m.name,
          label: m.display_name || m.name,
        })),
      },
      {
        id: "openrouter",
        label: "OpenRouter (Free)",
        shortLabel: "OpenRouter",
        executionMode: "cloud",
        available: Boolean(settingsRes?.openrouter_status?.available),
        configured: Boolean(settingsRes?.openrouter_configured),
        defaultModel:
          settingsRes?.openrouter_model || settingsRes?.openrouter_models?.[0]?.name || "",
        models: (settingsRes?.openrouter_models || []).map((m) => ({
          name: m.name,
          label: m.display_name || m.name,
        })),
      },
    ];
  }, []);

  const providerOptions = useMemo(
    () => buildProviderOptions(aiSettings, modelsData),
    [aiSettings, modelsData, buildProviderOptions]
  );

  const syncSelection = useCallback(
    (settingsRes, modelsRes, forceRoute = false) => {
      const options = buildProviderOptions(settingsRes, modelsRes);
      const route = settingsRes?.active_chat_route;

      setSelectedProviderState((prevProv) => {
        const prevOpt = options.find((o) => o.id === prevProv);
        let chosenProv = prevProv;

        if (forceRoute || !prevOpt || !prevOpt.available) {
          if (route?.provider && options.some((o) => o.id === route.provider && o.available)) {
            chosenProv = route.provider;
          } else {
            const firstReady = options.find((o) => o.available);
            chosenProv = firstReady?.id || route?.provider || "ollama";
          }
        }

        const chosenOpt = options.find((o) => o.id === chosenProv);
        setSelectedModel((prevModel) => {
          if (chosenOpt?.models?.length) {
            if (!forceRoute && chosenOpt.models.some((m) => m.name === prevModel)) {
              return prevModel;
            }
            if (chosenOpt.defaultModel && chosenOpt.models.some((m) => m.name === chosenOpt.defaultModel)) {
              return chosenOpt.defaultModel;
            }
            return chosenOpt.models[0].name;
          }
          return chosenOpt?.defaultModel || "";
        });

        return chosenProv;
      });
    },
    [buildProviderOptions]
  );

  const setSelectedProvider = useCallback(
    (nextProvider) => {
      setSelectedProviderState(nextProvider);
      const opt = providerOptions.find((o) => o.id === nextProvider);
      if (opt) {
        if (opt.defaultModel && opt.models.some((m) => m.name === opt.defaultModel)) {
          setSelectedModel(opt.defaultModel);
        } else {
          setSelectedModel(opt.models[0]?.name || opt.defaultModel || "");
        }
      }
    },
    [providerOptions]
  );

  const refreshWeather = useCallback(async (cityOverride) => {
    setWeatherLoading(true);
    try {
      // Fetch directly from the user's browser first to avoid Render shared-IP 429 limits.
      const data = await fetchBrowserWeather(cityOverride);
      setWeather(data);
      return data;
    } catch {
      try {
        const fallback = await emberApi.getWeather(cityOverride);
        setWeather(fallback);
        return fallback;
      } catch {
        return null;
      }
    } finally {
      setWeatherLoading(false);
    }
  }, []);

  const refreshSystem = useCallback(
    async ({ silent = false } = {}) => {
      if (silent) setRefreshing(true);
      else setLoading(true);

      try {
        const [healthRes, modelsRes, modesRes, settingsRes] = await Promise.all([
          emberApi.getHealth(),
          emberApi.getOllamaModels(),
          emberApi.getStudyModes(),
          emberApi.getAISettings().catch(() => null),
        ]);

        setHealth(healthRes);
        setModelsData(modelsRes);
        setStudyModes(modesRes);
        if (settingsRes) setAiSettings(settingsRes);
        setApiError(null);
        setLastCheckedAt(new Date());

        syncSelection(settingsRes, modelsRes, false);
      } catch (error) {
        setHealth(null);
        setModelsData({
          available: false,
          models: [],
          default_model: null,
          base_url: "",
          error: extractApiError(error),
        });
        setApiError(extractApiError(error));
        setLastCheckedAt(new Date());
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [syncSelection]
  );

  const applyUpdatedSettings = useCallback(
    (nextSettings) => {
      setAiSettings(nextSettings);
      syncSelection(nextSettings, modelsData, true);
    },
    [modelsData, syncSelection]
  );

  useEffect(() => {
    refreshSystem();
    refreshWeather();
  }, [refreshSystem, refreshWeather]);

  useEffect(() => {
    if (!selectedProvider) return;
    try {
      localStorage.setItem("ember-selected-provider", selectedProvider);
    } catch {
      // Ignore storage errors
    }
  }, [selectedProvider]);

  useEffect(() => {
    if (!selectedModel) return;
    try {
      localStorage.setItem("ember-selected-model", selectedModel);
    } catch {
      // Ignore storage errors
    }
  }, [selectedModel]);

  const activeRoute = aiSettings?.active_chat_route || null;
  const activeOption = providerOptions.find((o) => o.id === selectedProvider) || null;
  const activeProvider = activeOption?.available
    ? activeOption.id
    : activeRoute?.provider || (health?.ollama?.available ? "ollama" : null);
  const activeExecutionMode = activeOption?.available
    ? activeOption.executionMode
    : activeRoute?.execution_mode || (health?.ollama?.available ? "local" : null);
  const availableActiveModels = activeOption?.models || [];

  return (
    <SystemContext.Provider
      value={{
        health,
        modelsData,
        chatModels,
        embeddingModels,
        aiSettings,
        weather,
        weatherLoading,
        refreshWeather,
        activeRoute,
        providerOptions,
        selectedProvider,
        setSelectedProvider,
        activeProvider,
        activeExecutionMode,
        availableActiveModels,
        selectedModel,
        setSelectedModel,
        studyModes,
        loading,
        refreshing,
        apiError,
        lastCheckedAt,
        refreshSystem,
        applyUpdatedSettings,
      }}
    >
      {children}
    </SystemContext.Provider>
  );
}

export function useSystem() {
  const ctx = useContext(SystemContext);
  if (!ctx) throw new Error("useSystem must be used inside SystemProvider");
  return ctx;
}
