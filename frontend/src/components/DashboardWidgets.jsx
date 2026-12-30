import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Clock,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  Droplets,
  MapPin,
  Quote,
  RefreshCw,
  Sun,
  Wind,
} from "lucide-react";
import { emberApi } from "../api/client";
import { useSystem } from "../context/SystemContext";
import StatusBadge from "./StatusBadge";

function WeatherIcon({ iconKey, size = 24 }) {
  const props = { size, style: { color: "var(--accent-amber)" } };
  if (iconKey === "sun") return <Sun {...props} />;
  if (iconKey === "rain") return <CloudRain {...props} />;
  if (iconKey === "storm") return <CloudLightning {...props} />;
  if (iconKey === "snow") return <CloudSnow {...props} />;
  if (iconKey === "fog") return <CloudFog {...props} />;
  return <Cloud {...props} />;
}

export function getGreetingForHour(hour) {
  if (hour < 5) return "Good late night";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  if (hour < 21) return "Good evening";
  return "Good night";
}

export function LiveClockWeatherRow() {
  const { weather, weatherLoading, refreshWeather, aiSettings, applyUpdatedSettings } = useSystem();
  const [now, setNow] = useState(() => new Date());
  const [editingCity, setEditingCity] = useState(false);
  const [cityDraft, setCityDraft] = useState("");
  const [savingCity, setSavingCity] = useState(false);
  const [quote, setQuote] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const fetchQuote = async (refresh = false) => {
    setQuoteLoading(true);
    try {
      const q = await emberApi.getStudyQuote(refresh);
      setQuote(q);
    } catch {
      // Leave quiet if offline
    } finally {
      setQuoteLoading(false);
    }
  };

  useEffect(() => {
    fetchQuote(false);
  }, []);

  const handleCitySave = async (e) => {
    e.preventDefault();
    const cleaned = cityDraft.trim();
    if (!cleaned) return;
    setSavingCity(true);
    try {
      await refreshWeather(cleaned);
      const updated = await emberApi.updateAISettings({ weather_city: cleaned }).catch(() => null);
      if (updated) applyUpdatedSettings(updated);
      setEditingCity(false);
    } finally {
      setSavingCity(false);
    }
  };

  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const formattedTime = now.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const formattedDate = now.toLocaleDateString([], {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  const providerCards = [
    {
      key: "ollama",
      label: "Ollama",
      mode: "Offline",
      available: Boolean(aiSettings?.ollama_status?.available),
      configured: true,
    },
    {
      key: "gemini",
      label: "Gemini",
      mode: "Cloud",
      available: Boolean(aiSettings?.gemini_status?.available),
      configured: Boolean(aiSettings?.gemini_configured),
    },
    {
      key: "groq",
      label: "Groq",
      mode: "Cloud",
      available: Boolean(aiSettings?.groq_status?.available),
      configured: Boolean(aiSettings?.groq_configured),
    },
    {
      key: "openrouter",
      label: "OpenRouter",
      mode: "Cloud",
      available: Boolean(aiSettings?.openrouter_status?.available),
      configured: Boolean(aiSettings?.openrouter_configured),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Live Clock Card */}
        <div className="ember-card ember-card-interactive ember-fade-in ember-delay-1 rounded-xl p-5 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs" style={{ color: "var(--text-secondary)" }}>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Clock size={14} style={{ color: "var(--accent-amber)" }} />
              Local Time
            </span>
            <span className="text-[11px] truncate max-w-[140px]" style={{ color: "var(--text-muted)" }}>
              {tz}
            </span>
          </div>
          <div
            className="text-2xl sm:text-3xl font-semibold tracking-tight tabular-nums"
            style={{ color: "var(--text-primary)" }}
          >
            {formattedTime}
          </div>
          <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
            {formattedDate}
          </p>
        </div>

        {/* Live Weather Card (Open-Meteo, no API key needed) */}
        <div className="ember-card ember-card-interactive ember-fade-in ember-delay-2 rounded-xl p-5 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                setCityDraft(weather?.city || aiSettings?.weather_city || "New Delhi");
                setEditingCity((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 font-medium hover:opacity-80 min-w-0"
              style={{ color: "var(--text-secondary)" }}
              title="Click to change weather city"
            >
              <MapPin size={13} style={{ color: "var(--accent-amber)" }} className="shrink-0" />
              <span className="truncate">
                {weather?.city || aiSettings?.weather_city || "Set City"}
                {weather?.country ? `, ${weather.country}` : ""}
              </span>
            </button>
            <button
              type="button"
              onClick={() => refreshWeather()}
              disabled={weatherLoading}
              className="rounded p-1 hover:opacity-80 shrink-0"
              style={{ color: "var(--text-muted)" }}
              title="Refresh weather"
              aria-label="Refresh weather"
            >
              <RefreshCw size={12} className={weatherLoading ? "animate-spin" : ""} />
            </button>
          </div>

          {editingCity ? (
            <form onSubmit={handleCitySave} className="flex items-center gap-2 py-1">
              <input
                type="text"
                value={cityDraft}
                onChange={(e) => setCityDraft(e.target.value)}
                placeholder="City name..."
                className="flex-1 rounded-lg px-2.5 py-1.5 text-xs ember-input min-w-0"
                autoFocus
              />
              <button
                type="submit"
                disabled={savingCity || !cityDraft.trim()}
                className="rounded-lg px-2.5 py-1.5 text-xs ember-btn-primary shrink-0"
              >
                Save
              </button>
            </form>
          ) : weather?.available ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <WeatherIcon iconKey={weather.icon_key} size={28} />
                  <div>
                    <div
                      className="text-2xl font-semibold tracking-tight tabular-nums"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {weather.temperature_c?.toFixed(1)}°C
                    </div>
                    <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
                      {weather.condition}
                    </div>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-4 text-[11px]" style={{ color: "var(--text-muted)" }}>
                <span className="inline-flex items-center gap-1">
                  <Droplets size={11} /> {weather.humidity_percent}%
                </span>
                <span className="inline-flex items-center gap-1">
                  <Wind size={11} /> {weather.wind_speed_kmh} km/h
                </span>
                <span>Feels {weather.feels_like_c?.toFixed(0)}°C</span>
              </div>
            </>
          ) : (
            <p className="text-xs py-2" style={{ color: "var(--text-muted)" }}>
              {weatherLoading
                ? "Fetching live weather..."
                : weather?.error || "Click city name above to load Open-Meteo weather."}
            </p>
          )}
        </div>

        {/* Daily Study Quote Card */}
        <div className="ember-card ember-card-interactive ember-fade-in ember-delay-3 rounded-xl p-5 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs" style={{ color: "var(--text-secondary)" }}>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Quote size={13} style={{ color: "var(--accent-amber)" }} />
              Study Inspiration
            </span>
            <button
              type="button"
              onClick={() => fetchQuote(true)}
              disabled={quoteLoading}
              className="rounded p-1 hover:opacity-80"
              style={{ color: "var(--text-muted)" }}
              title="New quote"
              aria-label="New quote"
            >
              <RefreshCw size={12} className={quoteLoading ? "animate-spin" : ""} />
            </button>
          </div>
          {quote ? (
            <>
              <p className="text-xs leading-relaxed line-clamp-3" style={{ color: "var(--text-primary)" }}>
                &ldquo;{quote.text}&rdquo;
              </p>
              <div className="flex items-center justify-between text-[11px]" style={{ color: "var(--text-muted)" }}>
                <span className="truncate">— {quote.author}</span>
                <span className="shrink-0 ml-2 capitalize">{quote.source}</span>
              </div>
            </>
          ) : (
            <p className="text-xs py-2" style={{ color: "var(--text-muted)" }}>
              Loading inspiration...
            </p>
          )}
        </div>
      </div>

      {/* Multi-Provider Live Strip */}
      <div className="ember-card ember-fade-in ember-delay-4 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
          AI Providers
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {providerCards.map((p) => {
            const tone = p.available ? "ok" : p.configured ? "err" : "neutral";
            const statusText = p.available
              ? `${p.label} · ${p.mode}`
              : p.configured
              ? `${p.label} · Check key`
              : `${p.label} · Setup`;
            return (
              <Link key={p.key} to="/settings" className="hover:opacity-90 transition-opacity">
                <StatusBadge tone={tone} label={statusText} />
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
