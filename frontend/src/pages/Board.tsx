import { useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, FileText, GitBranch, KanbanSquare, UserRound } from "lucide-react";
import { api } from "../api";
import { useApp } from "../AppContext";
import { Badge, Empty, formatDate, PageHeader, PRIORITY_LABEL, SkeletonCards, TASK_LABEL, useLoad } from "../components/ui";
import type { Task, TaskStatus } from "../types";

const COLUMNS: TaskStatus[] = ["TODO", "IN_PROGRESS", "BLOCKED", "DONE"];

export default function Board() {
  const { projectId, notify, refreshProjects } = useApp();
  const { data, loading, error, setData } = useLoad(
    () => (projectId ? api.tasks(projectId) : Promise.resolve([])), [projectId]);
  const users = useLoad(() => api.users(), []);
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<TaskStatus | null>(null);

  const update = async (task: Task, patch: { status?: TaskStatus; assignee?: string }) => {
    const before = data;
    setData((list) => (list ?? []).map((t) => (t.id === task.id ? { ...t, ...patch } : t)));
    try {
      await api.updateTask(task.id, patch);
      if (patch.status) notify(`«${task.title}» → ${TASK_LABEL[patch.status]}`);
      refreshProjects();
    } catch (e) {
      setData(before);
      notify((e as Error).message, "error");
    }
  };

  const today = new Date().toISOString().slice(0, 10);

  return (
    <>
      <PageHeader title="Tablero" subtitle="Solo aparecen tareas aprobadas. Arrastra una tarjeta o usa el selector para cambiar su estado." />
      {error && <p className="error-text">{error}</p>}
      {loading && !data && <SkeletonCards count={4} h={260} label="Cargando tablero" />}
      {data && data.length === 0 && (
        <Empty icon={<KanbanSquare />} title="El tablero está vacío">
          Aprueba propuestas en <Link to="/approvals" className="link">Aprobaciones</Link> para crear tareas.
        </Empty>
      )}
      {data && data.length > 0 && (
        <div className="board">
          {COLUMNS.map((col) => {
            const tasks = data.filter((t) => t.status === col);
            return (
              <section key={col}
                className={`column col-${col.toLowerCase()} ${over === col ? "over" : ""}`}
                onDragOver={(e) => { e.preventDefault(); setOver(col); }}
                onDragLeave={() => setOver(null)}
                onDrop={() => {
                  setOver(null);
                  const t = data.find((x) => x.id === dragId);
                  if (t && t.status !== col) update(t, { status: col });
                }}>
                <header><Badge value={col} label={TASK_LABEL[col]} /> <span className="muted">{tasks.length}</span></header>
                {tasks.map((t) => {
                  const overdue = t.due_date && t.due_date < today && t.status !== "DONE";
                  const waiting = t.dependencies.filter((d) => d.status !== "DONE");
                  return (
                    <article key={t.id} className="task" draggable onDragStart={() => setDragId(t.id)} onDragEnd={() => setDragId(null)}>
                      <div className="row between">
                        <Badge value={t.priority} label={PRIORITY_LABEL[t.priority]} />
                        <select className="mini-select" value={t.status} onChange={(e) => update(t, { status: e.target.value as TaskStatus })}>
                          {COLUMNS.map((c) => <option key={c} value={c}>{TASK_LABEL[c]}</option>)}
                        </select>
                      </div>
                      <h4>{t.title}</h4>
                      <p className={`meta ${overdue ? "danger-text" : ""}`}><CalendarDays size={13} /> {formatDate(t.due_date)}{overdue && " · vencida"}</p>
                      <p className="meta"><UserRound size={13} />
                        <select className="mini-select" value={t.assignee ?? ""} onChange={(e) => update(t, { assignee: e.target.value })}>
                          <option value="">Rol: {t.role ?? "sin rol"} (sin asignar)</option>
                          {(users.data ?? []).map((u) => <option key={u.id} value={u.name}>{u.name} · {u.role}</option>)}
                        </select>
                      </p>
                      {waiting.length > 0 && (
                        <p className="meta warn-text"><GitBranch size={13} /> Espera: {waiting.map((d) => d.title).join(", ")}</p>
                      )}
                      <p className="meta muted" title={t.evidence}><FileText size={13} /> {t.source_filename}</p>
                    </article>
                  );
                })}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
