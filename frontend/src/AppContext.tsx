import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, writeLocal } from "./api";
import type { AppConfig, Project, User } from "./types";

interface Toast { id: number; text: string; kind: "ok" | "error" | "info" }

interface Ctx {
  config: AppConfig | null;
  user: User | null;
  projects: Project[];
  projectId: string | null;
  project: Project | null;
  setProjectId: (id: string) => void;
  refreshProjects: () => Promise<void>;
  notify: (text: string, kind?: Toast["kind"]) => void;
  logout: () => void;
  toasts: Toast[];
}

const AppCtx = createContext<Ctx | null>(null);

export function AppProvider({ children, onLogout }: { children: ReactNode; onLogout: () => void }) {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectIdState] = useState<string | null>(() => {
    try { return window.localStorage.getItem("tf.project"); } catch { return null; }
  });
  const [toasts, setToasts] = useState<Toast[]>([]);

  const notify = useCallback((text: string, kind: Toast["kind"] = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 6000 : 3500);
  }, []);

  const refreshProjects = useCallback(async () => {
    const list = await api.projects();
    setProjects(list);
    setProjectIdState((current) => (current && list.some((p) => p.id === current) ? current : list[0]?.id ?? null));
  }, []);

  useEffect(() => {
    api.config().then(setConfig).catch((e) => notify(e.message, "error"));
    refreshProjects().catch((e) => notify(e.message, "error"));
  }, [refreshProjects, notify]);

  const setProjectId = (id: string) => {
    setProjectIdState(id);
    writeLocal("tf.project", id);
  };

  const logout = () => {
    writeLocal("tf.user", null);
    writeLocal("tf.demoKey", null);
    onLogout();
  };

  const value = useMemo<Ctx>(() => ({
    config, user: config?.user ?? null, projects, projectId,
    project: projects.find((p) => p.id === projectId) ?? null,
    setProjectId, refreshProjects, notify, logout, toasts,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [config, projects, projectId, toasts, refreshProjects, notify]);

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp(): Ctx {
  const ctx = useContext(AppCtx);
  if (!ctx) throw new Error("useApp fuera de AppProvider");
  return ctx;
}
