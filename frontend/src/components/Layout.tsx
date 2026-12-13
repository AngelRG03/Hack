import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import {
  Activity, CheckCircle2, Cloud, FolderKanban, Inbox, KanbanSquare, LayoutGrid, LogOut, Menu, ShieldAlert, X,
} from "lucide-react";
import { useApp } from "../AppContext";
import { Brand } from "./Brand";

const WORKSPACE = [
  { to: "/", label: "Inicio", icon: LayoutGrid, end: true },
  { to: "/inbox", label: "Bandeja de entrada", icon: Inbox },
  { to: "/approvals", label: "Aprobaciones", icon: CheckCircle2 },
  { to: "/board", label: "Tablero", icon: KanbanSquare },
  { to: "/projects", label: "Proyectos", icon: FolderKanban },
];
const INSIGHTS = [
  { to: "/risks", label: "Centro de riesgos", icon: ShieldAlert },
  { to: "/activity", label: "Actividad", icon: Activity },
  { to: "/architecture", label: "Arquitectura AWS", icon: Cloud },
];

export function initials(name: string): string {
  return name.split(" ").map((w) => w[0]).slice(0, 2).join("");
}

export default function Layout() {
  const { config, user, projects, projectId, setProjectId, logout, toasts, project } = useApp();
  const pending = project?.pending_proposals ?? 0;
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => { setOpen(false); window.scrollTo({ top: 0 }); }, [location.pathname]);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("keydown", onKey); };
  }, []);

  const link = ({ to, label, icon: Icon, end }: typeof WORKSPACE[number]) => (
    <NavLink key={to} to={to} end={end} className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}>
      <Icon size={17} strokeWidth={1.8} />
      <span>{label}</span>
      {to === "/approvals" && pending > 0 && <em className="count" aria-label={`${pending} por aprobar`}>{pending}</em>}
    </NavLink>
  );

  return (
    <div className={`shell ${open ? "nav-open" : ""}`}>
      <aside className="sidebar" id="sidebar" aria-label="Navegación principal">
        <div className="row between">
          <Brand />
          {open && <button className="ghost icon" onClick={() => setOpen(false)} aria-label="Cerrar menú"><X size={18} /></button>}
        </div>
        <nav className="nav-group">
          <span className="nav-title">Espacio de trabajo</span>
          {WORKSPACE.map(link)}
        </nav>
        <nav className="nav-group">
          <span className="nav-title">Inteligencia</span>
          {INSIGHTS.map(link)}
        </nav>
        <div className="sidebar-foot">
          {config && (
            <div className="engine" title={config.bedrock_model_id ?? undefined}>
              <span className={`dot ${config.llm_mode === "bedrock" ? "on" : "warn"}`} />
              <div>
                <strong>{config.llm_mode === "bedrock" ? "IA activa" : "Modo respaldo"}</strong>
                {config.llm_mode === "bedrock" ? `Amazon Bedrock · ${config.bedrock_model_id}` : "Extractor determinista, sin Bedrock"}
              </div>
            </div>
          )}
        </div>
      </aside>
      <div className="scrim" onClick={() => setOpen(false)} aria-hidden="true" />

      <div className="main">
        <header className={`topbar ${scrolled ? "scrolled" : ""}`}>
          <div className="row gap">
            <button className="ghost icon menu-btn" onClick={() => setOpen(true)} aria-label="Abrir menú"
              aria-expanded={open} aria-controls="sidebar"><Menu size={20} /></button>
            <label className="project-select">
              <span>Proyecto</span>
              <select value={projectId ?? ""} onChange={(e) => setProjectId(e.target.value)} aria-label="Proyecto actual">
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          </div>
          <div className="row gap">
            {user && (
              <div className="user">
                <span className="avatar" aria-hidden="true">{initials(user.name)}</span>
                <div>
                  <strong>{user.name}</strong>
                  <small>{user.role}</small>
                </div>
              </div>
            )}
            <button className="ghost icon" onClick={logout} title="Cerrar sesión" aria-label="Cerrar sesión"><LogOut size={17} /></button>
          </div>
        </header>
        <main className="content">
          <div className="page" key={location.pathname}>
            <Outlet />
          </div>
        </main>
      </div>

      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}
      </div>
    </div>
  );
}
