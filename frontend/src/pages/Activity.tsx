import { Activity as ActivityIcon, Bot, Check, FileText, Pencil, X } from "lucide-react";
import { api } from "../api";
import { useApp } from "../AppContext";
import { ACTION_LABEL, Empty, formatDateTime, PageHeader, Skeleton, TASK_LABEL, useLoad } from "../components/ui";
import type { EventItem } from "../types";

function icon(action: string) {
  if (action.includes("APPROVED")) return <Check size={14} />;
  if (action.includes("REJECTED") || action.includes("FAILED")) return <X size={14} />;
  if (action.includes("EDITED") || action.includes("TASK")) return <Pencil size={14} />;
  if (action === "PROPOSAL_CREATED") return <Bot size={14} />;
  return <FileText size={14} />;
}

function describe(e: EventItem): string {
  const d = e.details as Record<string, unknown>;
  if (e.action === "TASK_UPDATED") {
    const changes = (d.changes ?? {}) as Record<string, { from: string; to: string }>;
    const status = changes.status;
    if (status) return `«${d.title}»: ${TASK_LABEL[status.from] ?? status.from} → ${TASK_LABEL[status.to] ?? status.to}`;
    return `«${d.title}»`;
  }
  if (e.action === "DOCUMENT_ANALYZED") {
    const engine = d.engine === "bedrock" ? "Amazon Bedrock" : "motor de respaldo";
    return `${d.filename} · ${d.proposals} propuestas · ${engine}${d.latency_ms ? ` · ${d.latency_ms} ms` : ""}`;
  }
  if (e.action === "PROPOSAL_REJECTED" && d.reason) return `«${d.title}» — motivo: ${d.reason}`;
  if (e.action === "PROPOSAL_EDITED") {
    return `«${d.title}» (${Object.keys((d.changes ?? {}) as object).join(", ")})`;
  }
  if (d.title) return `«${d.title}»${d.source ? ` · ${d.source}` : ""}`;
  if (d.filename) return String(d.filename);
  if (d.name) return String(d.name);
  if (d.error) return String(d.error);
  return "";
}

export function ActivityList({ events, compact }: { events: EventItem[]; compact?: boolean }) {
  if (!events.length) return <Empty title="Sin actividad todavía" />;
  return (
    <ul className={`timeline ${compact ? "compact" : ""}`}>
      {events.map((e) => (
        <li key={e.id} className={`ev ${e.action.toLowerCase()}`}>
          <span className="ev-icon">{icon(e.action)}</span>
          <div className="grow">
            <div>
              <strong>{e.action === "PROPOSAL_CREATED" ? "SCOUT" : e.actor}</strong>{" "}
              {e.action === "PROPOSAL_CREATED" ? "propuso una tarea" : ACTION_LABEL[e.action] ?? e.action}
            </div>
            <small className="muted">{describe(e)}</small>
          </div>
          <time className="muted tiny">{formatDateTime(e.timestamp)}</time>
        </li>
      ))}
    </ul>
  );
}

export default function Activity() {
  const { projectId } = useApp();
  const { data, loading, error } = useLoad(() => (projectId ? api.events(projectId) : Promise.resolve([])), [projectId]);
  return (
    <>
      <PageHeader title="Actividad" subtitle="Trazabilidad: quién procesó, aprobó, rechazó o movió cada elemento y cuándo." />
      {error && <p className="error-text">{error}</p>}
      {loading && !data ? <div className="panel stack" role="status" aria-label="Cargando actividad"><Skeleton h={40} /><Skeleton h={40} /><Skeleton h={40} /></div> : (
        <div className="panel">
          {data && data.length ? <ActivityList events={data} /> : <Empty icon={<ActivityIcon />} title="Sin actividad todavía" />}
        </div>
      )}
    </>
  );
}
