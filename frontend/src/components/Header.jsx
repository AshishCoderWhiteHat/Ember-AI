import { useEffect, useState } from "react";
import { Cloud, CloudFog, CloudLightning, CloudRain, CloudSnow, Menu, Moon, RefreshCw, Sun } from "lucide-react";
import { useLocation } from "react-router-dom";
import { PROVIDER_LABELS, useSystem } from "../context/SystemContext";
import { useTheme } from "../context/ThemeContext";
import StatusBadge from "./StatusBadge";

const PAGE_TITLES = {
  "/": { title: "Dashboard", subtitle: "Learn Smarter. Think Deeper. Go Further." },
  "/tutor": { title: "AI Study Tutor", subtitle: "Interactive academic assistant across local & cloud AI" },
  "/settings": { title: "AI Settings", subtitle: "Hardware specs, Ollama, Gemini, Groq, OpenRouter & privacy" },
  "/documents": { title: "My Documents", subtitle: "Upload PDFs, PPTX, DOCX & ask grounded or hybrid questions" },
  "/notes": { title: "Notes Generator", subtitle: "Structured academic study notes with examples & exam questions" },
  "/summarizer": { title: "Summarizer", subtitle: "Chapter, detailed, revision & topic-wise summaries" },
  "/quizzes": { title: "Quiz Center", subtitle: "JSON-validated quizzes with auto-grading & explanations" },
  "/flashcards": { title: "Flashcards", subtitle: "Interactive flip cards with Known / Needs Revision tracking" },
  "/analytics": { title: "Study Analytics", subtitle: "Quiz trends, weak topics, mastery & 14-day study activity" },
};

function WeatherMiniIcon({ iconKey }) {
  const props = { size: 13, style: { color: "var(--accent-amber)" } };
  if (iconKey === "sun") return <Sun {...props} />;
  if (iconKey === "rain") return <CloudRain {...props} />;
  if (iconKey === "storm") return <CloudLightning {...props} />;
  if (iconKey === "snow") return <CloudSnow {...props} />;
  if (iconKey === "fog") return <CloudFog {...props} />;
  return <Cloud {...props} />;
}

export default function Header({ onOpenMobile }) {
  const { pathname } = useLocation();
  const { health, weather, activeProvider, activeExecutionMode, loading, refreshing, refreshSystem } =
    useSystem();
  const { theme, toggleTheme } = useTheme();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const meta = PAGE_TITLES[pathname] || PAGE_TITLES["/"];
  const apiOnline = Boolean(health);

  let badgeTone = "neutral";
  let badgeLabel = "Checking...";
  if (!loading) {
    if (!apiOnline) {
      badgeTone = "err";
      badgeLabel = "Backend Offline";
    } else if (activeProvider && activeExecutionMode === "cloud") {
      badgeTone = "warn";
      badgeLabel = `Cloud · ${PROVIDER_LABELS[activeProvider] || activeProvider}`;
    } else if (activeProvider === "ollama") {
      badgeTone = "ok";
      badgeLabel = "Local · Ollama";
    } else {
      badgeTone = "warn";
      badgeLabel = "No AI Provider";
    }
  }

  const timeLabel = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  return (
    <header
      className="flex h-16 items-center justify-between gap-4 px-4 sm:px-6 shrink-0"
      style={{
        backgroundColor: "var(--bg-secondary)",
        borderBottom: "1px solid var(--border-subtle)",
      }}
    >
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobile}
          className="inline-flex lg:hidden rounded-lg p-2 ember-btn-secondary"
          aria-label="Open navigation menu"
        >
          <Menu size={18} />
        </button>

        <div className="min-w-0">
          <h1
            className="text-base sm:text-lg font-semibold truncate"
            style={{ color: "var(--text-primary)" }}
          >
            {meta.title}
          </h1>
          <p
            className="hidden sm:block text-xs truncate"
            style={{ color: "var(--text-secondary)" }}
          >
            {meta.subtitle}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        {/* Subtle Live Time + Weather Pill */}
        <div
          className="hidden md:inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs"
          style={{
            backgroundColor: "var(--bg-primary)",
            border: "1px solid var(--border-subtle)",
            color: "var(--text-secondary)",
          }}
        >
          <span className="font-medium tabular-nums" style={{ color: "var(--text-primary)" }}>
            {timeLabel}
          </span>
          {weather?.available && (
            <>
              <span style={{ color: "var(--border-strong)" }}>|</span>
              <span className="inline-flex items-center gap-1" title={`${weather.city}: ${weather.condition}`}>
                <WeatherMiniIcon iconKey={weather.icon_key} />
                <span className="tabular-nums">{Math.round(weather.temperature_c)}°C</span>
              </span>
            </>
          )}
        </div>

        <StatusBadge tone={badgeTone} label={badgeLabel} />

        <button
          type="button"
          onClick={() => refreshSystem({ silent: true })}
          disabled={refreshing}
          className="inline-flex items-center justify-center rounded-lg p-2 ember-btn-secondary"
          title="Refresh backend and AI provider status"
          aria-label="Refresh backend and AI provider status"
        >
          <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} />
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          className="inline-flex items-center justify-center rounded-lg p-2 ember-btn-secondary"
          title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
          aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
        >
          {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
        </button>
      </div>
    </header>
  );
}
