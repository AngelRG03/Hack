import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";

export const PRIORITY_LABEL: Record<string, string> = { HIGH: "Alta", MEDIUM: "Media", LOW: "Baja" };
export const SEVERITY_LABEL = PRIORITY_LABEL;
export const TASK_LABEL: Record<string, string> = {
  TODO: "Por hacer", IN_PROGRESS: "En progreso", BLOCKED: "Bloqueada", DONE: "Hecha",
};
export const PROPOSAL_LABEL: Record<string, string> = {
  PENDING_APPROVAL: "Por aprobar", APPROVED: "Aprobada", REJECTED: "Rechazada",
};
export const DOC_LABEL: Record<string, string> = {
  UPLOADING: "Subiendo", UPLOADED: "Listo para analizar", ANALYZED: "Analizado", FAILED: "Error", NEEDS_OCR: "Requiere OCR",
};
export const ACTION_LABEL: Record<string, string> = {
  PROJECT_CREATED: "creó el proyecto",
  DOCUMENT_UPLOADED: "subió un documento",
  DOCUMENT_ANALYZED: "analizó un documento",
  ANALYSIS_FAILED: "intentó analizar (falló)",
  PROPOSAL_CREATED: "SCOUT propuso una tarea",
  PROPOSAL_EDITED: "editó una propuesta",
  PROPOSAL_APPROVED: "aprobó una propuesta",
  PROPOSAL_REJECTED: "rechazó una propuesta",
  TASK_UPDATED: "actualizó una tarea",
};

const TONE: Record<string, string> = {
  HIGH: "red", MEDIUM: "amber", LOW: "slate",
  TODO: "blue", IN_PROGRESS: "violet", BLOCKED: "red", DONE: "green",
  PENDING_APPROVAL: "amber", APPROVED: "green", REJECTED: "slate",
  UPLOADING: "slate", UPLOADED: "blue", ANALYZED: "green", FAILED: "red", NEEDS_OCR: "amber",
};

export function Badge({ value, label, tone }: { value?: string; label?: string; tone?: string }) {
  const t = tone ?? (value ? TONE[value] : "slate") ?? "slate";
  return <span className={`badge tone-${t}`}>{label ?? value}</span>;
}

export function formatDate(iso?: string | null): string {
  if (!iso) return "No especificada";
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" });
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleString("es-MX", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function Spinner({ label }: { label?: string }) {
  return (
    <span className="spinner" role="status">
      <Loader2 size={16} className="spin" /> {label}
    </span>
  );
}

/** Bloque de carga con brillo; úsalo en lugar de spinners para contenido con forma conocida. */
export function Skeleton({ h = 16, w = "100%", r }: { h?: number; w?: number | string; r?: number }) {
  return <span className="skeleton" style={{ display: "block", height: h, width: w, borderRadius: r }} aria-hidden="true" />;
}

export function SkeletonCards({ count = 3, h = 180, label = "Cargando…" }: { count?: number; h?: number; label?: string }) {
  return (
    <div className="cards" role="status" aria-label={label}>
      {Array.from({ length: count }, (_, i) => <Skeleton key={i} h={h} r={20} />)}
      <span className="sr-only">{label}</span>
    </div>
  );
}

/** Medidor de progreso (0–1). */
export function Meter({ value, label }: { value: number | null; label: string }) {
  const pct = value === null ? 0 : Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div className={`meter ${value === null ? "empty-meter" : ""}`} role="progressbar" aria-label={label}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={value === null ? undefined : pct}>
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}

export interface Segment { key: string; label: string; value: number; color: string; dark?: boolean }

/** Barra segmentada (partes de un todo) con leyenda, tooltip y tabla accesible. */
export function SegmentedBar({ segments, title, unit = "" }: { segments: Segment[]; title: string; unit?: string }) {
  const total = segments.reduce((a, s) => a + s.value, 0);
  const share = (v: number) => (total ? Math.round((v / total) * 100) : 0);
  return (
    <figure style={{ margin: 0 }}>
      <div className="segbar" role="img"
        aria-label={`${title}: ${segments.map((s) => `${s.label} ${s.value}${unit} (${share(s.value)}%)`).join(", ")}`}>
        {total === 0 && <div className="seg" style={{ flex: 1, background: "var(--slate-soft)", animation: "none" }} />}
        {segments.filter((s) => s.value > 0).map((s, i) => (
          <div key={s.key} className={`seg ${s.dark ? "on-dark" : ""}`} tabIndex={0}
            style={{ flex: s.value, background: s.color, animationDelay: `${i * 80}ms` }}>
            {share(s.value) >= 14 && <span aria-hidden="true">{share(s.value)}%</span>}
            <span className="tip" role="tooltip">{s.label}: {s.value}{unit} · {share(s.value)}%</span>
          </div>
        ))}
      </div>
      <figcaption className="legend">
        {segments.map((s) => (
          <span key={s.key}><i style={{ background: s.color }} />{s.label} <b>{s.value}</b></span>
        ))}
      </figcaption>
      <table className="sr-only">
        <caption>{title}</caption>
        <thead><tr><th>Categoría</th><th>Cantidad</th><th>Porcentaje</th></tr></thead>
        <tbody>{segments.map((s) => <tr key={s.key}><td>{s.label}</td><td>{s.value}</td><td>{share(s.value)}%</td></tr>)}</tbody>
      </table>
    </figure>
  );
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      {icon}
      <strong>{title}</strong>
      {children && <p>{children}</p>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {actions && <div className="row gap">{actions}</div>}
    </header>
  );
}

/** Carga datos y permite recargar. Evita repetir estado de carga/errores en cada página. */
export function useLoad<T>(loader: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(loader, deps);
  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setData(await run());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [run]);
  useEffect(() => { reload(); }, [reload]);
  return { data, error, loading, reload, setData };
}
