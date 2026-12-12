import { Link } from "react-router-dom";
import { AlertTriangle, CheckSquare, FileText, ListTodo, Upload } from "lucide-react";
import { api } from "../api";
import { useApp } from "../AppContext";
import { Badge, Empty, PageHeader, SEVERITY_LABEL, Spinner, TASK_LABEL, useLoad } from "../components/ui";
import { ActivityList } from "./Activity";

export default function Overview() {
  const { projectId, project, user } = useApp();
  const { data, loading, error } = useLoad(
    () => (projectId ? api.summary(projectId) : Promise.resolve(null)), [projectId]);
  const pending = useLoad(
    () => (projectId ? api.proposals(projectId) : Promise.resolve([])), [projectId]);

  if (!projectId) return <Spinner label="Cargando proyecto…" />;
  const c = data?.counts;
  const toApprove = (pending.data ?? []).filter((p) => p.status === "PENDING_APPROVAL").slice(0, 4);

  return (
    <>
      <PageHeader
        title={project?.name ?? "Overview"}
        subtitle={`Hola, ${user?.name.split(" ")[0] ?? ""}. Esto es lo que requiere atención hoy.`}
        actions={<Link className="btn primary" to="/inbox"><Upload size={16} /> Subir solicitud</Link>}
      />
      {error && <p className="error-text">{error}</p>}
      {loading && !data && <Spinner label="Cargando resumen…" />}

      {c && (
        <section className="kpis">
          <Link to="/board" className="kpi">
            <ListTodo size={18} />
            <span className="kpi-value">{c.tasks_open}</span>
            <span className="kpi-label">Tareas abiertas</span>
            <small className="muted">
              {Object.entries(c.tasks_by_status).filter(([k]) => k !== "DONE").map(([k, v]) => `${TASK_LABEL[k]}: ${v}`).join(" · ")}
            </small>
          </Link>
          <Link to="/approvals" className={`kpi ${c.proposals_pending ? "accent" : ""}`}>
            <CheckSquare size={18} />
            <span className="kpi-value">{c.proposals_pending}</span>
            <span className="kpi-label">Propuestas por aprobar</span>
            <small className="muted">{c.proposals_approved} aprobadas · {c.proposals_rejected} rechazadas</small>
          </Link>
          <Link to="/risks" className={`kpi ${c.risks_high ? "danger" : ""}`}>
            <AlertTriangle size={18} />
            <span className="kpi-value">{c.risks}</span>
            <span className="kpi-label">Riesgos detectados</span>
            <small className="muted">{c.risks_high} de severidad alta</small>
          </Link>
          <Link to="/inbox" className="kpi">
            <FileText size={18} />
            <span className="kpi-value">{c.documents_analyzed}/{c.documents}</span>
            <span className="kpi-label">Documentos analizados</span>
            <small className="muted">PDF digital o texto pegado</small>
          </Link>
        </section>
      )}

      <section className="grid-2">
        <div className="panel">
          <div className="panel-head">
            <h2>Acciones pendientes</h2>
            <Link to="/approvals" className="link">Ver bandeja</Link>
          </div>
          {toApprove.length === 0 && (data?.risks.length ?? 0) === 0 && (
            <Empty title="Nada pendiente">Sube una solicitud de cliente para que SCOUT proponga tareas.</Empty>
          )}
          <ul className="list">
            {toApprove.map((p) => (
              <li key={p.id}>
                <Badge value="PENDING_APPROVAL" label="Por aprobar" />
                <div className="grow">
                  <strong>{p.title}</strong>
                  <small className="muted">de {p.source_filename} · {p.suggested_role}</small>
                </div>
                <Badge value={p.priority} label={`Prioridad ${p.priority === "HIGH" ? "alta" : p.priority === "LOW" ? "baja" : "media"}`} />
              </li>
            ))}
            {(data?.risks ?? []).slice(0, 3).map((r) => (
              <li key={r.id}>
                <Badge value={r.severity} label={`Riesgo ${SEVERITY_LABEL[r.severity].toLowerCase()}`} />
                <div className="grow">
                  <strong>{r.title}</strong>
                  <small className="muted">{r.reason}</small>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <div className="panel">
          <div className="panel-head">
            <h2>Actividad reciente</h2>
            <Link to="/activity" className="link">Ver todo</Link>
          </div>
          <ActivityList events={data?.recent_activity ?? []} compact />
        </div>
      </section>
    </>
  );
}
