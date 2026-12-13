import { Lightbulb, ShieldAlert, ShieldCheck } from "lucide-react";
import { api } from "../api";
import { useApp } from "../AppContext";
import { Badge, Empty, PageHeader, SEVERITY_LABEL, SkeletonCards, useLoad } from "../components/ui";

const TYPE_LABEL: Record<string, string> = {
  OVERDUE: "Vencida",
  DUE_SOON: "Vence pronto",
  BLOCKED: "Bloqueada",
  DEPENDENCY_BLOCKED: "Dependencia bloqueada",
  DEPENDENCY_REJECTED: "Requisito rechazado",
  DATE_CONFLICT: "Conflicto de fechas",
  DEPENDENCY_NO_DATE: "Requisito sin fecha",
  ORDER_VIOLATION: "Orden de ejecución",
  MISSING_DATE: "Sin fecha",
  MISSING_INFO: "Información faltante",
};

export default function Risks() {
  const { projectId } = useApp();
  const { data, loading, error } = useLoad(
    () => (projectId ? api.summary(projectId) : Promise.resolve(null)), [projectId]);
  const risks = data?.risks ?? [];

  return (
    <>
      <PageHeader title="Centro de riesgos"
        subtitle="GUARDIAN revisa fechas, estados y dependencias. Solo reporta un riesgo cuando hay evidencia que lo demuestra." />
      {error && <p className="error-text">{error}</p>}
      {loading && !data && <SkeletonCards count={3} h={220} label="GUARDIAN revisando el plan" />}
      {data && risks.length === 0 && (
        <Empty icon={<ShieldCheck />} title="Sin riesgos detectados">
          No hay tareas vencidas, dependencias bloqueadas ni fechas en conflicto con la información disponible.
        </Empty>
      )}
      <div className="cards">
        {risks.map((r) => (
          <article key={r.id} className={`card risk sev-${r.severity.toLowerCase()}`}>
            <header className="row gap wrap">
              <ShieldAlert size={18} />
              <Badge value={r.severity} label={`Severidad ${SEVERITY_LABEL[r.severity].toLowerCase()}`} />
              <Badge tone="slate" label={TYPE_LABEL[r.type] ?? r.type} />
            </header>
            <h3>{r.title}</h3>
            <p>{r.reason}</p>
            <div className="affected">
              <span className="muted tiny">Afecta a</span>
              {r.affected.map((a) => (
                <span key={a.id} className="chip">
                  {a.kind === "task" ? "Tarea" : a.kind === "proposal" ? "Propuesta" : "Documento"}: {a.title}
                </span>
              ))}
            </div>
            {r.evidence && <blockquote className="evidence"><p>“{r.evidence}”</p></blockquote>}
            <p className="recommendation"><Lightbulb size={14} /> {r.recommendation}</p>
          </article>
        ))}
      </div>
    </>
  );
}
