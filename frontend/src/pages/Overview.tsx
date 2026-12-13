import { Link, useNavigate } from "react-router-dom";
import {
  AlertOctagon, AlertTriangle, ArrowRight, CheckCircle2, ClipboardPaste, FileText, FolderPlus, Info,
  KanbanSquare, ListTodo, ShieldAlert, Sparkles, Upload,
} from "lucide-react";
import { api } from "../api";
import { useApp } from "../AppContext";
import { AiOrb } from "../components/Brand";
import { Empty, Meter, SegmentedBar, Skeleton, TASK_LABEL, useLoad } from "../components/ui";
import type { Risk, Summary } from "../types";
import { ActivityList } from "./Activity";

const SEV_ORDER: Record<Risk["severity"], number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };
const SEV_TEXT: Record<Risk["severity"], string> = { HIGH: "Severidad alta", MEDIUM: "Severidad media", LOW: "Severidad baja" };

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
}

function progressOf(s: Summary | undefined): number | null {
  if (!s) return null;
  const by = s.counts.tasks_by_status;
  const total = Object.values(by).reduce((a, b) => a + b, 0);
  return total ? (by.DONE ?? 0) / total : null;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default function Overview() {
  const { projectId, project, projects, user, setProjectId } = useApp();
  const navigate = useNavigate();
  const summary = useLoad(() => (projectId ? api.summary(projectId) : Promise.resolve(null)), [projectId]);
  const proposals = useLoad(() => (projectId ? api.proposals(projectId) : Promise.resolve([])), [projectId]);
  const portfolio = useLoad(
    () => Promise.all(projects.map((p) => api.summary(p.id).catch(() => null))),
    [projects.map((p) => `${p.id}:${p.open_tasks}:${p.pending_proposals}`).join("|")]);

  const s = summary.data;
  const c = s?.counts;
  const by = c?.tasks_by_status;
  const progress = progressOf(s ?? undefined);
  const pendingList = (proposals.data ?? []).filter((p) => p.status === "PENDING_APPROVAL");
  const risks = [...(s?.risks ?? [])].sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity]);
  const firstName = user?.name.split(" ")[0] ?? "";
  const rawToday = new Date().toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" });
  const today = rawToday.charAt(0).toUpperCase() + rawToday.slice(1);

  const brief = (() => {
    if (!c) return null;
    const parts: JSX.Element[] = [];
    if (c.proposals_pending) parts.push(<span key="p">tienes <em>{plural(c.proposals_pending, "propuesta", "propuestas")}</em> esperando tu revisión</span>);
    if (c.risks_high) parts.push(<span key="r"><em>{plural(c.risks_high, "riesgo alto", "riesgos altos")}</em> que conviene atender</span>);
    else if (c.risks) parts.push(<span key="r"><em>{plural(c.risks, "riesgo", "riesgos")}</em> de menor severidad</span>);
    const tail = progress !== null
      ? <> El proyecto lleva <em>{Math.round(progress * 100)} %</em> completado, con {plural(c.tasks_open, "tarea abierta", "tareas abiertas")}.</>
      : c.documents === 0 ? <> Sube la primera solicitud del cliente para empezar.</> : <> Aprueba propuestas para crear las primeras tareas.</>;
    if (!parts.length) return <>Todo en orden: no hay pendientes ni riesgos en <em>{project?.name}</em>.{tail}</>;
    return <>Hoy {parts.reduce<JSX.Element[]>((acc, p, i) => (i ? [...acc, <span key={`y${i}`}> y </span>, p] : [p]), [])}.{tail}</>;
  })();
  const briefAction = c?.proposals_pending ? { to: "/approvals", label: "Revisar propuestas" }
    : c?.risks ? { to: "/risks", label: "Ver riesgos" } : { to: "/inbox", label: "Subir solicitud" };

  if (!projectId) {
    return <div className="stack" role="status" aria-label="Cargando proyecto"><Skeleton h={60} w={360} /><Skeleton h={120} r={28} /></div>;
  }

  return (
    <>
      <section className="dash-hero">
        <div>
          <p className="date">{today}</p>
          <h1>{greeting()}, {firstName}.</h1>
        </div>
        <Link className="btn primary" to="/inbox"><Upload size={16} /> Subir solicitud</Link>
      </section>

      {summary.error && <p className="error-text" role="alert">{summary.error}</p>}

      <section className="brief" aria-label="Resumen personalizado">
        <AiOrb className="orb-sm" />
        <div>
          <span className="label"><Sparkles size={13} /> Resumen de GUARDIAN · {project?.name}</span>
          {brief ? <p>{brief}</p> : <div className="stack"><Skeleton h={18} w="90%" /><Skeleton h={18} w="60%" /></div>}
        </div>
        <Link className="btn" to={briefAction.to}>{briefAction.label} <ArrowRight size={15} /></Link>
      </section>

      <section className="kpis" aria-label="Indicadores">
        {!c ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} h={150} r={20} />) : (
          <>
            <Link to="/board" className="kpi">
              <span className="kpi-top">Tareas abiertas <span className="kpi-icon"><ListTodo size={17} /></span></span>
              <span className="kpi-value">{c.tasks_open}</span>
              <small className="muted">{by?.IN_PROGRESS ?? 0} en progreso · {by?.BLOCKED ?? 0} bloqueadas</small>
            </Link>
            <Link to="/approvals" className={`kpi ${c.proposals_pending ? "ai" : ""}`}>
              <span className="kpi-top">Por aprobar <span className="kpi-icon"><Sparkles size={17} /></span></span>
              <span className="kpi-value">{c.proposals_pending}</span>
              <small className="muted">{c.proposals_approved} aprobadas · {c.proposals_rejected} rechazadas</small>
            </Link>
            <Link to="/risks" className={`kpi ${c.risks_high ? "danger" : ""}`}>
              <span className="kpi-top">Riesgos <span className="kpi-icon"><ShieldAlert size={17} /></span></span>
              <span className="kpi-value">{c.risks}</span>
              <small className="muted">{c.risks_high} de severidad alta</small>
            </Link>
            <Link to="/inbox" className="kpi accent">
              <span className="kpi-top">Documentos <span className="kpi-icon"><FileText size={17} /></span></span>
              <span className="kpi-value">{c.documents_analyzed}<span className="muted" style={{ fontSize: 22 }}>/{c.documents}</span></span>
              <small className="muted">analizados con IA</small>
            </Link>
          </>
        )}
      </section>

      <nav className="quick" aria-label="Accesos rápidos">
        <Link to="/inbox"><span className="qi"><Upload size={17} /></span>Subir documento</Link>
        <Link to="/inbox?modo=texto"><span className="qi"><ClipboardPaste size={17} /></span>Pegar texto</Link>
        <Link to="/approvals"><span className="qi"><CheckCircle2 size={17} /></span>Revisar propuestas</Link>
        <Link to="/board"><span className="qi"><KanbanSquare size={17} /></span>Abrir tablero</Link>
        <Link to="/projects"><span className="qi"><FolderPlus size={17} /></span>Nuevo proyecto</Link>
      </nav>

      <div className="dash-grid">
        <div>
          <section className="panel">
            <div className="panel-head">
              <div>
                <h2>Progreso del proyecto</h2>
                <p className="sub">Tareas aprobadas por estado</p>
              </div>
              <Link to="/board" className="link">Abrir tablero</Link>
            </div>
            {!by ? <Skeleton h={28} r={6} /> : (
              <SegmentedBar title="Tareas por estado" segments={[
                { key: "TODO", label: TASK_LABEL.TODO, value: by.TODO ?? 0, color: "var(--s1)", dark: true },
                { key: "IN_PROGRESS", label: TASK_LABEL.IN_PROGRESS, value: by.IN_PROGRESS ?? 0, color: "var(--s2)" },
                { key: "DONE", label: TASK_LABEL.DONE, value: by.DONE ?? 0, color: "var(--s3)" },
                { key: "BLOCKED", label: TASK_LABEL.BLOCKED, value: by.BLOCKED ?? 0, color: "var(--s4)" },
              ]} />
            )}
            {c && (
              <div className="statline">
                <div><b>{progress === null ? "—" : `${Math.round(progress * 100)} %`}</b><span>Completado</span></div>
                <div><b>{c.proposals_approved}</b><span>Propuestas aprobadas</span></div>
                <div><b>{c.documents_analyzed}</b><span>Documentos analizados</span></div>
              </div>
            )}
          </section>

          <section className="panel">
            <div className="panel-head">
              <div>
                <h2>Proyectos activos</h2>
                <p className="sub">Avance = tareas hechas sobre tareas aprobadas</p>
              </div>
              <Link to="/projects" className="link">Ver todos</Link>
            </div>
            <div className="projects-list">
              {projects.filter((p) => p.status === "ACTIVE").map((p) => {
                const ps = portfolio.data?.[projects.indexOf(p)] ?? undefined;
                const pr = progressOf(ps);
                return (
                  <button key={p.id} className={`proj-row ${p.id === projectId ? "current" : ""}`}
                    onClick={() => { setProjectId(p.id); navigate("/board"); }}>
                    <span>
                      <strong>{p.name}</strong>
                      <small>{plural(p.open_tasks ?? 0, "tarea abierta", "tareas abiertas")} · {p.pending_proposals ?? 0} por aprobar</small>
                    </span>
                    {portfolio.loading && !portfolio.data ? <Skeleton h={8} /> : <Meter value={pr} label={`Avance de ${p.name}`} />}
                    <span className="pct">{pr === null ? <span className="muted tiny">Sin tareas</span> : `${Math.round(pr * 100)} %`}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>Actividad reciente</h2>
              <Link to="/activity" className="link">Ver todo</Link>
            </div>
            {!s ? <div className="stack"><Skeleton h={36} /><Skeleton h={36} /><Skeleton h={36} /></div>
              : <ActivityList events={s.recent_activity.slice(0, 6)} compact />}
          </section>
        </div>

        <div>
          <section className="panel">
            <div className="panel-head">
              <div>
                <h2><Sparkles size={18} color="var(--violet)" /> Recomendaciones</h2>
                <p className="sub">SCOUT y GUARDIAN, a partir de tus documentos</p>
              </div>
            </div>
            {!s || proposals.loading && !proposals.data ? (
              <div className="stack"><Skeleton h={76} r={14} /><Skeleton h={76} r={14} /></div>
            ) : (
              <ul className="recs">
                {pendingList.length > 0 && (
                  <li className="rec">
                    <span className="rec-icon ai"><Sparkles size={16} /></span>
                    <div>
                      <strong>Revisa {plural(pendingList.length, "propuesta", "propuestas")} de SCOUT</strong>
                      <p>{pendingList.slice(0, 2).map((p) => `«${p.title}»`).join(", ")}{pendingList.length > 2 ? "…" : ""}</p>
                      <Link to="/approvals" className="link">Ir a aprobaciones</Link>
                    </div>
                  </li>
                )}
                {risks.slice(0, 4).map((r) => (
                  <li key={r.id} className="rec">
                    <span className={`rec-icon ${r.severity.toLowerCase()}`}>
                      {r.severity === "HIGH" ? <AlertOctagon size={16} /> : r.severity === "MEDIUM" ? <AlertTriangle size={16} /> : <Info size={16} />}
                    </span>
                    <div>
                      <span className={`sev ${r.severity.toLowerCase()}`}>{SEV_TEXT[r.severity]}</span>
                      <strong>{r.recommendation}</strong>
                      <p>{r.title}</p>
                    </div>
                  </li>
                ))}
                {risks.length > 4 && <li><Link to="/risks" className="link">Ver los {risks.length} riesgos</Link></li>}
                {pendingList.length === 0 && risks.length === 0 && (
                  <li><Empty icon={<CheckCircle2 />} title="Nada que recomendar por ahora">
                    Cuando subas una solicitud, aquí verás qué revisar primero.
                  </Empty></li>
                )}
              </ul>
            )}
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>Riesgos por severidad</h2>
              <Link to="/risks" className="link">Centro de riesgos</Link>
            </div>
            {!s ? <Skeleton h={90} /> : (
              <ul className="sevlist" aria-label="Riesgos por severidad">
                {(["HIGH", "MEDIUM", "LOW"] as const).map((sev) => {
                  const n = risks.filter((r) => r.severity === sev).length;
                  const Icon = sev === "HIGH" ? AlertOctagon : sev === "MEDIUM" ? AlertTriangle : Info;
                  return (
                    <li key={sev} className={`sev-${sev.toLowerCase()}`}>
                      <Icon size={17} aria-hidden="true" />
                      <span>{SEV_TEXT[sev]}</span>
                      <b>{n}</b>
                      <Meter value={risks.length ? n / risks.length : 0} label={`${SEV_TEXT[sev]}: ${n} de ${risks.length}`} />
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
