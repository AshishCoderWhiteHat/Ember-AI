import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  Cpu,
  HardDrive,
  RefreshCw,
  Server,
  Sparkles,
} from "lucide-react";
import { emberApi, extractApiError } from "../api/client";
import StatusBadge from "./StatusBadge";

const POLL_INTERVAL_MS = 3000;

function formatBytes(bytes) {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes)) return "N/A";
  const gb = bytes / 1024 ** 3;
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  const mb = bytes / 1024 ** 2;
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${bytes} B`;
}

function formatProcessMemory(proc) {
  if (!proc?.available || proc.memory_rss_mb === null || proc.memory_rss_mb === undefined) {
    return "Unavailable";
  }
  if (proc.memory_rss_mb >= 1024) {
    return `${proc.memory_rss_gb.toFixed(2)} GB`;
  }
  return `${proc.memory_rss_mb.toFixed(1)} MB`;
}

function MeterBar({ percent, tone = "amber" }) {
  if (percent === null || percent === undefined || Number.isNaN(percent)) {
    return (
      <div
        className="h-2 w-full rounded-full"
        style={{ backgroundColor: "var(--bg-secondary)" }}
      />
    );
  }
  const clamped = Math.max(0, Math.min(100, Number(percent)));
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

export default function LiveResourceMonitoring() {
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [pausedByVisibility, setPausedByVisibility] = useState(false);

  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);

  const fetchMetrics = useCallback(async ({ manual = false } = {}) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    if (manual) setRefreshing(true);

    try {
      const data = await emberApi.getLiveMonitoring();
      if (!mountedRef.current) return;
      setSnapshot(data);
      setError(null);
    } catch (err) {
      if (!mountedRef.current) return;
      setError(extractApiError(err, "Unable to read live resource telemetry."));
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    let intervalId = null;

    const startPolling = () => {
      if (intervalId !== null) return;
      intervalId = window.setInterval(() => {
        if (document.visibilityState === "visible") {
          fetchMetrics();
        }
      }, POLL_INTERVAL_MS);
    };

    const stopPolling = () => {
      if (intervalId !== null) {
        window.clearInterval(intervalId);
        intervalId = null;
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        setPausedByVisibility(true);
        stopPolling();
      } else {
        setPausedByVisibility(false);
        fetchMetrics();
        startPolling();
      }
    };

    // Initial fetch and start polling only while tab is visible.
    fetchMetrics();
    if (document.visibilityState === "visible") {
      startPolling();
    } else {
      setPausedByVisibility(true);
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      mountedRef.current = false;
      stopPolling();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [fetchMetrics]);

  const sysRam = snapshot?.system_ram;
  const backend = snapshot?.ember_backend;
  const ollama = snapshot?.ollama;
  const gpu = snapshot?.gpu;
  const lastUpdated = snapshot?.timestamp
    ? new Date(snapshot.timestamp).toLocaleTimeString()
    : null;

  const loadingBadge = (() => {
    if (!ollama) return { tone: "neutral", label: "Checking..." };
    if (ollama.loading_status === "loaded") {
      const n = ollama.loaded_models.length;
      return { tone: "ok", label: `${n} Model${n === 1 ? "" : "s"} Loaded` };
    }
    if (ollama.loading_status === "idle") {
      return { tone: "neutral", label: "Idle (0 loaded)" };
    }
    return { tone: "warn", label: "Unavailable" };
  })();

  return (
    <section className="ember-card rounded-xl p-5 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Activity size={16} style={{ color: "var(--accent-amber)" }} />
            <h3 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
              Live Resource Monitoring
            </h3>
            <StatusBadge
              tone={error ? "err" : pausedByVisibility ? "neutral" : "ok"}
              label={error ? "Error" : pausedByVisibility ? "Paused" : "Live · 3s"}
            />
          </div>
          <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
            Real-time process and hardware telemetry. Automatically pauses when this page or tab is inactive.
            {lastUpdated ? ` · Updated ${lastUpdated}` : ""}
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchMetrics({ manual: true })}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ember-btn-secondary"
        >
          <RefreshCw size={13} className={refreshing ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      {error && (
        <div
          className="rounded-lg px-3.5 py-2.5 text-xs"
          style={{
            backgroundColor: "var(--status-err-bg)",
            border: "1px solid rgba(239, 68, 68, 0.28)",
            color: "var(--text-primary)",
          }}
        >
          {error}
        </div>
      )}

      {loading && !snapshot ? (
        <p className="text-xs py-4" style={{ color: "var(--text-muted)" }}>
          Reading live memory, process, and GPU metrics...
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* 1. System RAM */}
          <div
            className="rounded-lg p-4 space-y-2.5"
            style={{
              backgroundColor: "var(--bg-primary)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="inline-flex items-center gap-1.5 text-xs font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                <HardDrive size={14} style={{ color: "var(--accent-amber)" }} />
                System RAM
              </span>
              <span className="text-xs font-semibold" style={{ color: "var(--text-primary)" }}>
                {sysRam ? `${sysRam.used_percent.toFixed(1)}%` : "N/A"}
              </span>
            </div>

            <MeterBar
              percent={sysRam?.used_percent}
              tone={(sysRam?.used_percent ?? 0) >= 85 ? "err" : "amber"}
            />

            <div className="grid grid-cols-3 gap-2 text-[11px] pt-0.5">
              <div>
                <div style={{ color: "var(--text-muted)" }}>Total</div>
                <div className="font-medium" style={{ color: "var(--text-primary)" }}>
                  {sysRam ? `${sysRam.total_gb.toFixed(2)} GB` : "N/A"}
                </div>
              </div>
              <div>
                <div style={{ color: "var(--text-muted)" }}>Used</div>
                <div className="font-medium" style={{ color: "var(--text-primary)" }}>
                  {sysRam ? `${sysRam.used_gb.toFixed(2)} GB` : "N/A"}
                </div>
              </div>
              <div>
                <div style={{ color: "var(--text-muted)" }}>Available</div>
                <div className="font-medium" style={{ color: "var(--text-primary)" }}>
                  {sysRam ? `${sysRam.available_gb.toFixed(2)} GB` : "N/A"}
                </div>
              </div>
            </div>
          </div>

          {/* 2. EMBER Backend Process */}
          <div
            className="rounded-lg p-4 space-y-2.5"
            style={{
              backgroundColor: "var(--bg-primary)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="inline-flex items-center gap-1.5 text-xs font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                <Server size={14} style={{ color: "var(--accent-amber)" }} />
                EMBER Backend Process
              </span>
              <StatusBadge
                tone={backend?.status === "running" ? "ok" : "warn"}
                label={backend?.status === "running" ? "Running" : backend?.status || "Unavailable"}
              />
            </div>

            <div className="flex items-baseline justify-between gap-2">
              <div className="text-xl font-semibold tracking-tight" style={{ color: "var(--text-primary)" }}>
                {formatProcessMemory(backend)}
              </div>
              {backend?.pid && (
                <span className="text-[11px] font-mono" style={{ color: "var(--text-muted)" }}>
                  PID {backend.pid}
                </span>
              )}
            </div>

            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              {backend?.note || "FastAPI process RSS only (not system-wide RAM)."}
            </p>
          </div>

          {/* 3. GPU & VRAM */}
          <div
            className="rounded-lg p-4 space-y-2.5"
            style={{
              backgroundColor: "var(--bg-primary)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="inline-flex items-center gap-1.5 text-xs font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                <Sparkles size={14} style={{ color: "var(--accent-amber)" }} />
                GPU & VRAM
              </span>
              <span className="text-xs font-semibold" style={{ color: "var(--text-primary)" }}>
                {gpu?.available && gpu.utilization_percent !== null && gpu.utilization_percent !== undefined
                  ? `${gpu.utilization_percent.toFixed(0)}% util`
                  : gpu?.available
                  ? "Util N/A"
                  : "No GPU"}
              </span>
            </div>

            {gpu?.available ? (
              <>
                <div className="text-xs font-medium truncate" style={{ color: "var(--text-primary)" }} title={gpu.name || ""}>
                  {gpu.name}
                </div>
                <MeterBar
                  percent={gpu.used_percent}
                  tone={(gpu.used_percent ?? 0) >= 90 ? "err" : "ok"}
                />
                <div className="grid grid-cols-3 gap-2 text-[11px] pt-0.5">
                  <div>
                    <div style={{ color: "var(--text-muted)" }}>Total</div>
                    <div className="font-medium" style={{ color: "var(--text-primary)" }}>
                      {gpu.total_vram_gb !== null ? `${gpu.total_vram_gb.toFixed(2)} GB` : "N/A"}
                    </div>
                  </div>
                  <div>
                    <div style={{ color: "var(--text-muted)" }}>Used</div>
                    <div className="font-medium" style={{ color: "var(--text-primary)" }}>
                      {gpu.used_vram_gb !== null ? `${gpu.used_vram_gb.toFixed(2)} GB` : "N/A"}
                    </div>
                  </div>
                  <div>
                    <div style={{ color: "var(--text-muted)" }}>Available</div>
                    <div className="font-medium" style={{ color: "var(--text-primary)" }}>
                      {gpu.free_vram_gb !== null ? `${gpu.free_vram_gb.toFixed(2)} GB` : "N/A"}
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <p className="text-xs py-2" style={{ color: "var(--text-secondary)" }}>
                {gpu?.note || "Dedicated GPU metrics are unavailable on this machine."}
              </p>
            )}
          </div>

          {/* 4. Ollama Process & Loaded Models */}
          <div
            className="rounded-lg p-4 space-y-2.5"
            style={{
              backgroundColor: "var(--bg-primary)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="inline-flex items-center gap-1.5 text-xs font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                <Cpu size={14} style={{ color: "var(--accent-amber)" }} />
                Ollama Process & Loaded Models
              </span>
              <StatusBadge tone={loadingBadge.tone} label={loadingBadge.label} />
            </div>

            <div className="flex items-baseline justify-between gap-2">
              <div>
                <div className="text-xl font-semibold tracking-tight" style={{ color: "var(--text-primary)" }}>
                  {ollama?.process?.status === "running"
                    ? formatProcessMemory(ollama.process)
                    : ollama?.process?.status === "not_running"
                    ? "Not running"
                    : "Unavailable"}
                </div>
                <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                  {ollama?.process?.note || "Combined Ollama process RSS."}
                </div>
              </div>
              {ollama?.selected_model && (
                <div className="text-right text-[11px] shrink-0">
                  <div style={{ color: "var(--text-muted)" }}>Selected default</div>
                  <div className="font-medium font-mono" style={{ color: "var(--accent-amber)" }}>
                    {ollama.selected_model}
                  </div>
                </div>
              )}
            </div>

            {ollama?.error ? (
              <p className="text-[11px]" style={{ color: "var(--status-warn)" }}>
                {ollama.error}
              </p>
            ) : ollama?.loaded_models?.length > 0 ? (
              <div className="space-y-1.5 pt-1">
                {ollama.loaded_models.map((m) => (
                  <div
                    key={m.name}
                    className="flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-[11px]"
                    style={{
                      backgroundColor: "var(--bg-secondary)",
                      border: "1px solid var(--border-subtle)",
                    }}
                  >
                    <div className="min-w-0">
                      <div className="font-medium font-mono truncate" style={{ color: "var(--text-primary)" }}>
                        {m.name}
                      </div>
                      <div style={{ color: "var(--text-muted)" }}>
                        {[m.parameter_size, m.quantization_level].filter(Boolean).join(" · ") || "Loaded in memory"}
                      </div>
                    </div>
                    <div className="text-right shrink-0" style={{ color: "var(--text-secondary)" }}>
                      <div className="font-medium">{formatBytes(m.size_bytes)}</div>
                      {m.size_vram_bytes !== null && m.size_vram_bytes !== undefined && (
                        <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                          VRAM {formatBytes(m.size_vram_bytes)}
                          {m.size_ram_bytes ? ` · RAM ${formatBytes(m.size_ram_bytes)}` : ""}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[11px] pt-0.5" style={{ color: "var(--text-muted)" }}>
                No models are currently loaded in memory. Selecting a default model does not load it until a request runs.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
