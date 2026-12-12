import { NavLink, Outlet } from "react-router-dom";
import {
  Activity, CheckSquare, Cloud, FolderKanban, Inbox, KanbanSquare, LayoutDashboard, LogOut, ShieldAlert,
} from "lucide-react";
import { useApp } from "../AppContext";

const NAV = [
  { to: "/", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/inbox", label: "Inbox", icon: Inbox },
  { to: "/projects", label: "Projects", icon: FolderKanban },
  { to: "/approvals", label: "Approvals", icon: CheckSquare },
  { to: "/board", label: "Project Board", icon: KanbanSquare },
  { to: "/risks", label: "Risk Center", icon: ShieldAlert },
  { to: "/activity", label: "Activity Log", icon: Activity },
];

export default function Layout() {
  const { config, user, projects, projectId, setProjectId, logout, toasts, project } = useApp();
  const pending = project?.pending_proposals ?? 0;

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="logo">T</span>
          <div>
            <strong>TEAMFLOW</strong>
            <small>AI · NovaTech</small>
          </div>
        </div>
        <nav>
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => (isActive ? "active" : "")}>
              <Icon size={17} />
              <span>{label}</span>
              {to === "/approvals" && pending > 0 && <em className="count">{pending}</em>}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          <NavLink to="/architecture" className={({ isActive }) => (isActive ? "active" : "")}>
            <Cloud size={17} />
            <span>Arquitectura AWS</span>
          </NavLink>
          {config && (
            <div className="engine">
              <span className={`dot ${config.llm_mode === "bedrock" ? "on" : "warn"}`} />
              {config.llm_mode === "bedrock" ? `Bedrock · ${config.bedrock_model_id}` : "Modo respaldo (sin Bedrock)"}
            </div>
          )}
        </div>
      </aside>

      <div className="main">
        <div className="topbar">
          <label className="project-select">
            <span className="muted">Proyecto</span>
            <select value={projectId ?? ""} onChange={(e) => setProjectId(e.target.value)}>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <div className="row gap">
            {user && (
              <div className="user">
                <span className="avatar">{user.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}</span>
                <div>
                  <strong>{user.name}</strong>
                  <small>{user.role}</small>
                </div>
              </div>
            )}
            <button className="ghost icon" onClick={logout} title="Cerrar sesión"><LogOut size={16} /></button>
          </div>
        </div>
        <main className="content">
          <Outlet />
        </main>
      </div>

      <div className="toasts">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}
      </div>
    </div>
  );
}
