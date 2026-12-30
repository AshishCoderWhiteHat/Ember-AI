import { NavLink } from "react-router-dom";
import {
  BarChart3,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FileText,
  HelpCircle,
  Layers,
  LayoutDashboard,
  MessageSquare,
  Settings,
  Sparkles,
} from "lucide-react";
import EmberLogo from "./EmberLogo";

export const ACTIVE_NAV_ITEMS = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/tutor", label: "AI Tutor", icon: MessageSquare },
  { to: "/documents", label: "My Documents", icon: FileText },
  { to: "/notes", label: "Notes Generator", icon: BookOpen },
  { to: "/summarizer", label: "Summarizer", icon: Sparkles },
  { to: "/quizzes", label: "Quiz Center", icon: HelpCircle },
  { to: "/flashcards", label: "Flashcards", icon: Layers },
  { to: "/analytics", label: "Study Analytics", icon: BarChart3 },
  { to: "/settings", label: "AI Settings", icon: Settings },
];

export const ROADMAP_NAV_ITEMS = [];

export default function Sidebar({ collapsed, onToggleCollapse, mobileOpen, onCloseMobile }) {
  const navItemClass = ({ isActive }) =>
    `group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
      collapsed ? "justify-center px-2" : ""
    } ${isActive ? "" : "hover:opacity-100"}`;

  const navItemStyle = ({ isActive }) =>
    isActive
      ? {
          backgroundColor: "var(--accent-soft)",
          color: "var(--accent-amber)",
          border: "1px solid var(--accent-border)",
        }
      : {
          color: "var(--text-secondary)",
          border: "1px solid transparent",
        };

  const renderLinks = (items, showPhase = false) =>
    items.map(({ to, label, icon: Icon, phase }) => (
      <NavLink
        key={to}
        to={to}
        end={to === "/"}
        onClick={onCloseMobile}
        className={navItemClass}
        style={navItemStyle}
        title={collapsed ? (phase ? `${label} (${phase})` : label) : undefined}
      >
        <Icon size={18} className="shrink-0" />
        {!collapsed && (
          <span className="flex flex-1 items-center justify-between min-w-0">
            <span className="truncate">{label}</span>
            {showPhase && phase && (
              <span
                className="ml-2 rounded px-1.5 py-0.5 text-[10px] font-medium shrink-0"
                style={{
                  color: "var(--text-muted)",
                  backgroundColor: "var(--bg-primary)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                {phase}
              </span>
            )}
          </span>
        )}
      </NavLink>
    ));

  const sidebarContent = (
    <aside
      className={`flex h-full flex-col transition-all duration-200 ${
        collapsed ? "w-[72px]" : "w-[252px]"
      }`}
      style={{
        backgroundColor: "var(--bg-secondary)",
        borderRight: "1px solid var(--border-subtle)",
      }}
    >
      {/* Brand */}
      <div
        className={`flex h-16 items-center px-4 shrink-0 ${
          collapsed ? "justify-center" : "justify-between"
        }`}
        style={{ borderBottom: "1px solid var(--border-subtle)" }}
      >
        <NavLink to="/" onClick={onCloseMobile} className="min-w-0">
          <EmberLogo size={30} showText={!collapsed} showTagline={false} />
        </NavLink>

        {!collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="hidden lg:inline-flex rounded-md p-1.5 transition-colors hover:opacity-100"
            style={{ color: "var(--text-muted)" }}
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
          >
            <ChevronLeft size={16} />
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Main navigation">
        <div>
          {!collapsed && (
            <p
              className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: "var(--text-muted)" }}
            >
              Workspace
            </p>
          )}
          <div className="space-y-1">{renderLinks(ACTIVE_NAV_ITEMS)}</div>
        </div>

        {ROADMAP_NAV_ITEMS.length > 0 && (
          <div>
            {!collapsed && (
              <p
                className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider"
                style={{ color: "var(--text-muted)" }}
              >
                Planned Modules
              </p>
            )}
            <div className="space-y-1">{renderLinks(ROADMAP_NAV_ITEMS, true)}</div>
          </div>
        )}
      </nav>

      {/* Footer */}
      <div
        className="px-3 py-3 shrink-0"
        style={{ borderTop: "1px solid var(--border-subtle)" }}
      >
        {collapsed ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="hidden lg:flex w-full items-center justify-center rounded-lg py-2 transition-colors"
            style={{ color: "var(--text-secondary)" }}
            title="Expand sidebar"
            aria-label="Expand sidebar"
          >
            <ChevronRight size={18} />
          </button>
        ) : (
          <div
            className="rounded-lg px-3 py-2.5 text-xs"
            style={{
              backgroundColor: "var(--bg-primary)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <div className="font-medium" style={{ color: "var(--text-primary)" }}>
              Adaptive Engine
            </div>
            <div className="mt-0.5 text-[11px]" style={{ color: "var(--text-muted)" }}>
              Ollama local · Gemini cloud
            </div>
          </div>
        )}
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <div className="hidden lg:block h-full shrink-0">{sidebarContent}</div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-50 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
