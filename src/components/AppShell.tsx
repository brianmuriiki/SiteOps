"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  CreditCard,
  ExternalLink,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import { useTheme } from "./ThemeProvider";
import { StatusDot } from "./StatusBadge";
import { AiDrawer } from "./AiDrawer";
import type { Project } from "@/lib/types";
import { formatUrlHost } from "@/lib/format";

interface AppShellProps {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  projects?: Project[];
  upCount?: number;
  totalCount?: number;
  checkingAll?: boolean;
  onCheckAll?: () => void;
  onAddProject?: () => void;
  headerActions?: React.ReactNode;
  username?: string;
}

const NAV_ITEMS = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/projects", label: "Projects", icon: FolderKanban },
  { href: "/monitoring", label: "Uptime & SSL", icon: Activity },
  { href: "/renewals", label: "Renewals & Costs", icon: CreditCard },
  { href: "/assistant", label: "AI Assistant", icon: Sparkles },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function AppShell({
  title,
  subtitle,
  children,
  projects = [],
  upCount,
  totalCount,
  checkingAll = false,
  onCheckAll,
  onAddProject,
  headerActions,
  username = "admin",
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setCmdOpen(false);
        setAiOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  const filteredProjects = useMemo(() => {
    const q = cmdQuery.trim().toLowerCase();
    if (!q) return projects.slice(0, 8);
    return projects
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.primary_url ?? "").toLowerCase().includes(q) ||
          (p.provider ?? "").toLowerCase().includes(q) ||
          p.tags.some((t) => t.toLowerCase().includes(q))
      )
      .slice(0, 12);
  }, [projects, cmdQuery]);

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <Link
        href="/"
        onClick={() => setMobileOpen(false)}
        className="flex items-center gap-2.5 px-3.5 h-12 border-b shrink-0"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <div
          className="h-6 w-6 rounded-md flex items-center justify-center font-mono text-[11px] font-bold"
          style={{ backgroundColor: "var(--accent)", color: "#08101a" }}
        >
          SO
        </div>
        <div className="min-w-0">
          <div className="text-[13px] font-semibold leading-none tracking-tight">
            SiteOps
          </div>
          <div
            className="text-[10px] font-mono leading-tight mt-0.5"
            style={{ color: "var(--text-muted)" }}
          >
            control plane
          </div>
        </div>
      </Link>

      <nav className="flex-1 px-2 py-3 space-y-0.5 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const active =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs font-medium transition-colors"
              style={{
                backgroundColor: active ? "var(--accent-soft)" : "transparent",
                color: active ? "var(--accent-text)" : "var(--text-secondary)",
              }}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{item.label}</span>
            </Link>
          );
        })}

        {projects.length > 0 && (
          <div className="pt-4 mt-4 border-t" style={{ borderColor: "var(--border-subtle)" }}>
            <div
              className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-wider"
              style={{ color: "var(--text-muted)" }}
            >
              Pinned & Alerts
            </div>
            <div className="space-y-0.5">
              {projects
                .filter((p) => p.is_pinned || p.last_status === "down" || p.last_status === "degraded")
                .slice(0, 6)
                .map((p) => (
                  <Link
                    key={p.id}
                    href={`/projects/${p.id}`}
                    onClick={() => setMobileOpen(false)}
                    className="flex items-center gap-2 px-2.5 py-1.5 rounded text-[11px] row-hover transition-colors"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    <StatusDot status={p.last_status} />
                    <span className="truncate flex-1">{p.name}</span>
                  </Link>
                ))}
            </div>
          </div>
        )}
      </nav>

      <div
        className="p-2.5 border-t space-y-2 shrink-0"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <div
          className="flex items-center justify-between px-2 py-1.5 rounded-md text-[11px]"
          style={{ backgroundColor: "var(--bg-elevated)" }}
        >
          <span className="font-mono truncate" style={{ color: "var(--text-secondary)" }}>
            @{username}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={toggleTheme}
              className="p-1 rounded hover:opacity-80 cursor-pointer"
              style={{ color: "var(--text-secondary)" }}
              title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              aria-label="Toggle theme"
            >
              {theme === "dark" ? (
                <Sun className="h-3.5 w-3.5" />
              ) : (
                <Moon className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="p-1 rounded hover:opacity-80 cursor-pointer"
              style={{ color: "var(--text-secondary)" }}
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex" style={{ backgroundColor: "var(--bg-canvas)" }}>
      {/* Desktop Sidebar */}
      <aside
        className="hidden md:block w-[212px] shrink-0 border-r sticky top-0 h-screen"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
        }}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden flex"
          style={{ backgroundColor: "rgba(0,0,0,0.65)" }}
          onClick={() => setMobileOpen(false)}
        >
          <aside
            className="w-60 h-full border-r"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-strong)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header
          className="h-12 border-b sticky top-0 z-30 flex items-center justify-between gap-3 px-3 sm:px-5"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="md:hidden p-1.5 rounded hover:opacity-80 cursor-pointer"
              style={{ color: "var(--text-secondary)" }}
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-semibold truncate tracking-tight">
                  {title}
                </h1>
                {typeof upCount === "number" && typeof totalCount === "number" && totalCount > 0 && (
                  <span
                    className="hidden sm:inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums"
                    style={{
                      backgroundColor:
                        upCount === totalCount ? "var(--up-soft)" : "var(--warn-soft)",
                      color:
                        upCount === totalCount ? "var(--up-text)" : "var(--warn-text)",
                    }}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{
                        backgroundColor:
                          upCount === totalCount ? "var(--up)" : "var(--warn)",
                      }}
                    />
                    {upCount}/{totalCount} UP
                  </span>
                )}
              </div>
              {subtitle && (
                <p
                  className="hidden lg:block text-[11px] truncate leading-none mt-0.5"
                  style={{ color: "var(--text-muted)" }}
                >
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="btn-ghost hidden sm:inline-flex items-center gap-2 rounded-md px-2.5 py-1 text-[11px] cursor-pointer"
              style={{ color: "var(--text-secondary)" }}
            >
              <Search className="h-3 w-3" />
              <span>Quick jump</span>
              <kbd
                className="font-mono text-[10px] px-1 rounded"
                style={{ backgroundColor: "var(--bg-canvas)", color: "var(--text-muted)" }}
              >
                ⌘K
              </kbd>
            </button>

            {onCheckAll && (
              <button
                type="button"
                onClick={onCheckAll}
                disabled={checkingAll}
                className="btn-ghost inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium cursor-pointer"
              >
                <RefreshCw className={`h-3 w-3 ${checkingAll ? "animate-spin" : ""}`} />
                <span className="hidden sm:inline">
                  {checkingAll ? "Checking..." : "Check All"}
                </span>
              </button>
            )}

            {pathname !== "/assistant" && (
              <button
                type="button"
                onClick={() => setAiOpen(true)}
                className="btn-ghost inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium cursor-pointer"
                title="Open Quick AI Assistant"
              >
                <Sparkles className="h-3 w-3" style={{ color: "var(--accent)" }} />
                <span className="hidden sm:inline">AI</span>
              </button>
            )}

            {headerActions}

            {onAddProject && (
              <button
                type="button"
                onClick={onAddProject}
                className="btn-primary inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[11px] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Site</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-4 lg:p-5 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Command Palette */}
      {cmdOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-start justify-center pt-[12vh] p-4"
          style={{ backgroundColor: "rgba(3, 6, 12, 0.72)", backdropFilter: "blur(3px)" }}
          onClick={() => setCmdOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-xl overflow-hidden shadow-2xl"
            style={{
              backgroundColor: "var(--bg-surface)",
              border: "1px solid var(--border-strong)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="flex items-center gap-2.5 px-3.5 py-2.5 border-b"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <Search className="h-4 w-4 shrink-0" style={{ color: "var(--text-muted)" }} />
              <input
                autoFocus
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                placeholder="Jump to site, URL, provider, or page..."
                className="w-full bg-transparent text-xs focus:outline-none"
                style={{ color: "var(--text-primary)" }}
              />
              <button
                type="button"
                onClick={() => setCmdOpen(false)}
                className="p-0.5 rounded opacity-60 hover:opacity-100 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto p-1.5">
              <div
                className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider"
                style={{ color: "var(--text-muted)" }}
              >
                Pages
              </div>
              <div className="grid grid-cols-2 gap-1 mb-2">
                {NAV_ITEMS.map((item) => (
                  <button
                    key={item.href}
                    type="button"
                    onClick={() => {
                      setCmdOpen(false);
                      router.push(item.href);
                    }}
                    className="flex items-center gap-2 px-2.5 py-1.5 rounded text-xs row-hover text-left cursor-pointer"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    <item.icon className="h-3.5 w-3.5" />
                    {item.label}
                  </button>
                ))}
              </div>
              <div
                className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider"
                style={{ color: "var(--text-muted)" }}
              >
                Sites & Apps ({filteredProjects.length})
              </div>
              {filteredProjects.length === 0 ? (
                <div className="px-2.5 py-4 text-xs text-center" style={{ color: "var(--text-muted)" }}>
                  No matching projects
                </div>
              ) : (
                filteredProjects.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-2 rounded row-hover"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setCmdOpen(false);
                        router.push(`/projects/${p.id}`);
                      }}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <StatusDot status={p.last_status} />
                      <div className="min-w-0">
                        <div className="text-xs font-medium truncate">{p.name}</div>
                        <div
                          className="text-[10px] font-mono truncate"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {formatUrlHost(p.primary_url)}
                        </div>
                      </div>
                    </button>
                    {p.primary_url && (
                      <a
                        href={p.primary_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1 rounded hover:opacity-80"
                        style={{ color: "var(--text-secondary)" }}
                        title="Open live URL"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
      <AiDrawer open={aiOpen} onClose={() => setAiOpen(false)} />
    </div>
  );
}
