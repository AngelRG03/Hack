import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AlertTriangle, ClipboardPaste, FileText, Sparkles, Upload } from "lucide-react";
import { api, ApiError } from "../api";
import { useApp } from "../AppContext";
import { Badge, DOC_LABEL, Empty, formatDate, formatDateTime, PageHeader, Skeleton, Spinner, useLoad } from "../components/ui";
import type { DocumentItem, Proposal } from "../types";

const SAMPLE = `Asunto: Solicitud de propuesta para NovaTech Solutions
Fecha de emisión: 7 de diciembre de 2026

Necesitamos una propuesta comercial para implementar el servicio de soporte técnico. La propuesta debe incluir alcance, cronograma y costos. También necesitamos una cotización para 30 licencias. El equipo solicita recibir la propuesta el viernes 18 de diciembre de 2026. Antes de enviarla, el área técnica debe confirmar las especificaciones.`;

const STAGES = ["Extrayendo texto", "SCOUT extrae compromisos", "PLANNER organiza dependencias", "Validando evidencia y fechas"];

export default function InboxPage() {
  const { projectId, notify, refreshProjects, config } = useApp();
  const docs = useLoad(() => (projectId ? api.documents(projectId) : Promise.resolve([])), [projectId]);
  const [params] = useSearchParams();
  const [mode, setMode] = useState<"file" | "text">(params.get("modo") === "texto" ? "text" : "file");
  const [text, setText] = useState("");
  const [title, setTitle] = useState("Solicitud de cliente");
  const [busy, setBusy] = useState<string | null>(null);
  const [stage, setStage] = useState(0);
  const [failed, setFailed] = useState<{ doc: DocumentItem; message: string; canFallback: boolean } | null>(null);
  const [result, setResult] = useState<{ document: DocumentItem; proposals: Proposal[] } | null>(null);
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (params.get("modo") === "texto") setMode("text"); }, [params]);
  const maxMb = Math.round((config?.max_upload_bytes ?? 5242880) / 1048576);

  async function analyze(doc: DocumentItem, engine?: "bedrock" | "fallback") {
    setBusy(`Analizando ${doc.filename}`);
    setFailed(null);
    setResult(null);
    setStage(0);
    const timer = setInterval(() => setStage((s) => Math.min(s + 1, STAGES.length - 1)), 1600);
    try {
      const out = await api.analyze(doc.id, engine);
      setResult(out);
      notify(`${out.proposals.length} propuestas creadas a partir de ${doc.filename}`);
      await refreshProjects();
    } catch (e) {
      const err = e as ApiError;
      setFailed({ doc, message: err.message, canFallback: Boolean(err.body?.can_fallback) });
    } finally {
      clearInterval(timer);
      setBusy(null);
      docs.reload();
    }
  }

  async function onFile(file: File | undefined) {
    if (!file || !projectId) return;
    const ok = file.type === "application/pdf" || file.type === "text/plain" || /\.(pdf|txt)$/i.test(file.name);
    if (!ok) return notify("Solo se aceptan PDF digitales o archivos .txt.", "error");
    if (file.size > (config?.max_upload_bytes ?? 5242880)) return notify(`El archivo supera ${maxMb} MB.`, "error");
    setBusy(`Subiendo ${file.name} a S3`);
    try {
      const doc = await api.uploadFile(projectId, file);
      await analyze(doc);
    } catch (e) {
      notify((e as Error).message, "error");
      setBusy(null);
      docs.reload();
    }
  }

  async function onText() {
    if (!projectId) return;
    setBusy("Guardando texto");
    try {
      const doc = await api.createTextDocument(projectId, title, text);
      setText("");
      await analyze(doc);
    } catch (e) {
      notify((e as Error).message, "error");
      setBusy(null);
    }
  }

  return (
    <>
      <PageHeader title="Bandeja de entrada" subtitle="Sube un PDF digital o pega el texto de una solicitud. SCOUT propone tareas con evidencia; nada se crea sin tu aprobación." />

      <section className="panel">
        <div className="tabs">
          <button className={mode === "file" ? "active" : ""} onClick={() => setMode("file")}><Upload size={15} /> Subir archivo</button>
          <button className={mode === "text" ? "active" : ""} onClick={() => setMode("text")}><ClipboardPaste size={15} /> Pegar texto</button>
        </div>

        {mode === "file" ? (
          <div
            className={`dropzone ${drag ? "drag" : ""}`}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); onFile(e.dataTransfer.files[0]); }}
            onClick={() => !busy && fileRef.current?.click()}
          >
            <Upload size={28} />
            <strong>Arrastra un PDF o .txt aquí, o haz clic para elegirlo</strong>
            <small className="muted">PDF digital (con texto seleccionable) · máximo {maxMb} MB · se guarda en un bucket S3 privado</small>
            <input ref={fileRef} type="file" accept=".pdf,.txt,application/pdf,text/plain" hidden
              onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
          </div>
        ) : (
          <div className="stack">
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Título (p. ej. Correo de NovaTech)" />
            <textarea rows={8} value={text} onChange={(e) => setText(e.target.value)}
              placeholder="Pega aquí el correo, mensaje o instrucciones del cliente…" />
            <div className="row gap between">
              <button className="ghost" onClick={() => { setText(SAMPLE); setTitle("Solicitud NovaTech"); }}>
                <FileText size={15} /> Cargar ejemplo NovaTech
              </button>
              <button className="ai" disabled={text.trim().length < 20 || !!busy} onClick={onText}>
                <Sparkles size={15} /> Analizar
              </button>
            </div>
          </div>
        )}

        {busy && (
          <div className="progress">
            <Spinner label={busy} />
            {busy.startsWith("Analizando") && (
              <ol className="stages">
                {STAGES.map((s, i) => <li key={s} className={i < stage ? "done" : i === stage ? "now" : ""}>{s}</li>)}
              </ol>
            )}
          </div>
        )}

        {failed && (
          <div className="alert danger">
            <AlertTriangle size={18} />
            <div className="grow">
              <strong>No se pudo analizar {failed.doc.filename}</strong>
              <p>{failed.message}</p>
              {failed.canFallback && (
                <div className="row gap">
                  <button onClick={() => analyze(failed.doc, "bedrock")}>Reintentar con Bedrock</button>
                  <button className="ghost" onClick={() => analyze(failed.doc, "fallback")}>Usar análisis de respaldo (sin IA)</button>
                </div>
              )}
            </div>
          </div>
        )}

        {result && (
          <div className="alert ok">
            <Sparkles size={18} />
            <div className="grow">
              <strong>{result.proposals.length} propuestas listas para revisión</strong>
              <p>{result.document.summary}</p>
              <ul className="mini">
                {result.proposals.map((p) => (
                  <li key={p.id}>{p.execution_order}. {p.title} <span className="muted">· {formatDate(p.due_date)}</span></li>
                ))}
              </ul>
              <Link className="btn primary" to="/approvals">Revisar propuestas</Link>
            </div>
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel-head"><h2>Documentos del proyecto</h2></div>
        {docs.loading && !docs.data && <div className="stack" role="status" aria-label="Cargando documentos"><Skeleton h={64} /><Skeleton h={64} /></div>}
        {docs.data && docs.data.length === 0 && <Empty title="Aún no hay documentos">Sube la primera solicitud del cliente.</Empty>}
        <ul className="doc-list">
          {(docs.data ?? []).map((d) => (
            <li key={d.id}>
              <FileText size={18} className="muted" />
              <div className="grow">
                <div className="row gap wrap">
                  <strong>{d.filename}</strong>
                  <Badge value={d.status} label={DOC_LABEL[d.status]} />
                  {d.analysis && (
                    <Badge tone={d.analysis.engine === "bedrock" ? "violet" : "slate"}
                      label={d.analysis.engine === "bedrock" ? `Bedrock · ${d.analysis.latency_ms} ms` : "Respaldo"} />
                  )}
                </div>
                <small className="muted">
                  {formatDateTime(d.uploaded_at)} · {d.uploaded_by} · {(d.size / 1024).toFixed(1)} KB
                  {d.proposals_count !== undefined && ` · ${d.proposals_count} propuestas`}
                </small>
                {d.summary && <p className="summary">{d.summary}</p>}
                {d.missing_information && d.missing_information.length > 0 && (
                  <details>
                    <summary className="muted">Información faltante ({d.missing_information.length})</summary>
                    <ul className="mini">{d.missing_information.map((m) => <li key={m}>{m}</li>)}</ul>
                  </details>
                )}
                {d.error && <p className="error-text small">{d.error}</p>}
              </div>
              {(d.status === "UPLOADED" || d.status === "UPLOADING") && (
                <button disabled={!!busy} onClick={() => analyze(d)}><Sparkles size={15} /> Analizar</button>
              )}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
