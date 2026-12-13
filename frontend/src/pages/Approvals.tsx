import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Check, CheckSquare, FileText, GitBranch, Pencil, ShieldCheck, ShieldQuestion, X } from "lucide-react";
import { api } from "../api";
import { useApp } from "../AppContext";
import {
  Badge, Empty, formatDate, formatDateTime, PageHeader, PRIORITY_LABEL, PROPOSAL_LABEL, SkeletonCards, useLoad,
} from "../components/ui";
import type { Priority, Proposal } from "../types";

const ROLES = ["Gerencia", "Comercial", "Técnico", "Finanzas", "Operaciones", "Legal"];
type Filter = "PENDING_APPROVAL" | "APPROVED" | "REJECTED" | "ALL";

export default function Approvals() {
  const { projectId, notify, refreshProjects } = useApp();
  const { data, loading, error, reload, setData } = useLoad(
    () => (projectId ? api.proposals(projectId) : Promise.resolve([])), [projectId]);
  const [filter, setFilter] = useState<Filter>("PENDING_APPROVAL");

  const all = data ?? [];
  const byId = useMemo(() => Object.fromEntries(all.map((p) => [p.id, p])), [all]);
  const shown = all
    .filter((p) => filter === "ALL" || p.status === filter)
    .sort((a, b) => a.source_doc_id.localeCompare(b.source_doc_id) || a.execution_order - b.execution_order);
  const counts = {
    PENDING_APPROVAL: all.filter((p) => p.status === "PENDING_APPROVAL").length,
    APPROVED: all.filter((p) => p.status === "APPROVED").length,
    REJECTED: all.filter((p) => p.status === "REJECTED").length,
    ALL: all.length,
  };

  const replace = (p: Proposal) => setData((list) => (list ?? []).map((x) => (x.id === p.id ? p : x)));

  return (
    <>
      <PageHeader title="Aprobaciones" subtitle="Cada propuesta muestra su evidencia y origen. Solo la aprobación humana la convierte en tarea oficial." />
      <div className="tabs">
        {(["PENDING_APPROVAL", "APPROVED", "REJECTED", "ALL"] as Filter[]).map((f) => (
          <button key={f} className={filter === f ? "active" : ""} onClick={() => setFilter(f)}>
            {f === "ALL" ? "Todas" : PROPOSAL_LABEL[f]} <em className="count">{counts[f]}</em>
          </button>
        ))}
      </div>
      {error && <p className="error-text">{error}</p>}
      {loading && !data && <SkeletonCards count={3} h={300} label="Cargando propuestas" />}
      {data && shown.length === 0 && (
        <Empty icon={<CheckSquare />} title={filter === "PENDING_APPROVAL" ? "No hay propuestas por aprobar" : "Sin propuestas en esta vista"}>
          <Link to="/inbox" className="link">Sube una solicitud</Link> para que SCOUT genere propuestas.
        </Empty>
      )}
      <div className="cards">
        {shown.map((p) => (
          <ProposalCard key={p.id} p={p} byId={byId}
            onChange={async (updated, message) => {
              replace(updated);
              notify(message);
              await refreshProjects();
              if (filter !== "ALL") setTimeout(reload, 600);
            }}
            onError={(m) => notify(m, "error")}
          />
        ))}
      </div>
    </>
  );
}

function ProposalCard({ p, byId, onChange, onError }: {
  p: Proposal;
  byId: Record<string, Proposal>;
  onChange: (p: Proposal, message: string) => void;
  onError: (m: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    title: p.title, due_date: p.due_date ?? "", priority: p.priority, suggested_role: p.suggested_role ?? "",
  });
  const pending = p.status === "PENDING_APPROVAL";

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) { onError((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <article className={`card proposal ${p.status.toLowerCase()}`}>
      <header className="row between">
        <div className="row gap wrap">
          <span className="order" title="Orden de ejecución sugerido por PLANNER">{p.execution_order}</span>
          <Badge value={p.status} label={PROPOSAL_LABEL[p.status]} />
          <Badge value={p.priority} label={`Prioridad ${PRIORITY_LABEL[p.priority].toLowerCase()}`} />
          {p.edited && <Badge tone="blue" label="Editada" />}
        </div>
        <span className="confidence" title="Estimación orientativa del modelo, no una probabilidad calibrada">
          Confianza estimada
          <span className="bar"><span style={{ width: `${Math.round(p.confidence * 100)}%` }} /></span>
          {Math.round(p.confidence * 100)}%
        </span>
      </header>

      {editing ? (
        <div className="stack">
          <label>Título<input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
          <div className="row gap wrap">
            <label>Fecha límite<input type="date" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} /></label>
            <label>Prioridad
              <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as Priority })}>
                <option value="HIGH">Alta</option><option value="MEDIUM">Media</option><option value="LOW">Baja</option>
              </select>
            </label>
            <label>Responsable sugerido (rol)
              <select value={form.suggested_role} onChange={(e) => setForm({ ...form, suggested_role: e.target.value })}>
                {ROLES.map((r) => <option key={r}>{r}</option>)}
              </select>
            </label>
          </div>
          <div className="row gap">
            <button className="primary" disabled={busy} onClick={() => run(async () => {
              const updated = await api.editProposal(p.id, {
                title: form.title, due_date: form.due_date || null, priority: form.priority, suggested_role: form.suggested_role,
              });
              setEditing(false);
              onChange(updated, "Propuesta actualizada");
            })}>Guardar</button>
            <button className="ghost" onClick={() => setEditing(false)}>Cancelar</button>
          </div>
        </div>
      ) : (
        <>
          <h3>{p.title}</h3>
          <dl className="facts">
            <div><dt>Fecha límite</dt><dd>{formatDate(p.due_date)}{p.due_date_text && <small className="muted"> · «{p.due_date_text}»</small>}</dd></div>
            <div><dt>Responsable sugerido</dt><dd>{p.suggested_role ?? "—"}</dd></div>
            <div><dt>Motor</dt><dd>{p.engine === "bedrock" ? "Amazon Bedrock" : "Respaldo"}</dd></div>
          </dl>
        </>
      )}

      <blockquote className="evidence">
        <div className="row gap between">
          <span className="row gap"><FileText size={14} /> {p.source_filename}</span>
          {p.evidence_verified
            ? <span className="verified"><ShieldCheck size={14} /> Evidencia verificada en el documento</span>
            : <span className="unverified"><ShieldQuestion size={14} /> Evidencia no encontrada literal: revisar</span>}
        </div>
        <p>“{p.evidence}”</p>
      </blockquote>

      {(p.depends_on.length > 0 || p.role_reason) && (
        <div className="planner">
          <strong>PLANNER</strong>
          {p.depends_on.length > 0 && (
            <p><GitBranch size={13} /> Depende de: {p.depends_on.map((d) => `«${byId[d]?.title ?? d}»`).join(", ")}</p>
          )}
          {p.role_reason && <p className="muted">{p.role_reason}</p>}
        </div>
      )}

      {pending && !editing && (
        rejecting ? (
          <div className="row gap">
            <input className="grow" placeholder="Motivo del rechazo (opcional)" value={reason} onChange={(e) => setReason(e.target.value)} />
            <button className="danger" disabled={busy} onClick={() => run(async () => {
              const updated = await api.reject(p.id, reason);
              onChange(updated, "Propuesta rechazada; no se creó tarea");
            })}>Confirmar rechazo</button>
            <button className="ghost" onClick={() => setRejecting(false)}>Cancelar</button>
          </div>
        ) : (
          <footer className="row gap">
            <button className="success" disabled={busy} onClick={() => run(async () => {
              const out = await api.approve(p.id);
              onChange(out.proposal, `Aprobada: «${out.task.title}» ya está en el tablero`);
            })}><Check size={15} /> Aprobar</button>
            <button disabled={busy} onClick={() => setEditing(true)}><Pencil size={15} /> Editar</button>
            <button className="ghost danger-text" disabled={busy} onClick={() => setRejecting(true)}><X size={15} /> Rechazar</button>
          </footer>
        )
      )}
      {!pending && p.decided_by && (
        <p className="tiny muted">
          {p.status === "APPROVED" ? "Aprobada" : "Rechazada"} por {p.decided_by} · {formatDateTime(p.decided_at)}
          {p.reject_reason && ` · Motivo: ${p.reject_reason}`}
        </p>
      )}
    </article>
  );
}
