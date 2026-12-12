import { useApp } from "../AppContext";
import { API_URL } from "../api";
import { PageHeader } from "../components/ui";

type Box = { x: number; y: number; w: number; h: number; title: string; sub: string; tone: string };

const BOXES: Box[] = [
  { x: 20, y: 150, w: 170, h: 74, title: "React + Vite", sub: "AWS Amplify Hosting", tone: "#4f8cff" },
  { x: 250, y: 150, w: 170, h: 74, title: "Amazon API Gateway", sub: "HTTP API · throttling", tone: "#8b7cf6" },
  { x: 470, y: 130, w: 230, h: 114, title: "AWS Lambda", sub: "FastAPI + Mangum", tone: "#f5a524" },
  { x: 750, y: 30, w: 190, h: 74, title: "Amazon Bedrock", sub: "Converse API · tool use", tone: "#22c55e" },
  { x: 750, y: 150, w: 190, h: 74, title: "Amazon DynamoDB", sub: "Tabla única PK/SK", tone: "#4f8cff" },
  { x: 750, y: 270, w: 190, h: 74, title: "Amazon S3 (privado)", sub: "PDF/TXT originales", tone: "#ef4444" },
];

function Arrow({ d, label, dashed }: { d: string; label?: string; dashed?: boolean }) {
  const m = d.match(/M\s*([\d.]+)\s+([\d.]+).*?([\d.]+)\s+([\d.]+)\s*$/);
  const lx = m ? (Number(m[1]) + Number(m[3])) / 2 : 0;
  const ly = m ? (Number(m[2]) + Number(m[4])) / 2 - 8 : 0;
  return (
    <g>
      <path d={d} fill="none" stroke="#7d8db5" strokeWidth={1.6} markerEnd="url(#arrow)" strokeDasharray={dashed ? "5 4" : undefined} />
      {label && <text x={lx} y={ly} textAnchor="middle" fontSize={11} fill="#9fb0d6" stroke="#111a30" strokeWidth={4} paintOrder="stroke">{label}</text>}
    </g>
  );
}

export default function Architecture() {
  const { config } = useApp();
  return (
    <>
      <PageHeader title="Arquitectura AWS"
        subtitle="AWS conecta procesamiento, IA, almacenamiento y aplicación. TEAMFLOW transforma información en ejecución trazable." />
      <section className="panel">
        <svg viewBox="0 0 960 370" className="arch" role="img" aria-label="Diagrama de arquitectura de TEAMFLOW en AWS">
          <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0 0 L10 5 L0 10 z" fill="#7d8db5" />
            </marker>
          </defs>
          <Arrow d="M190 187 L250 187" label="HTTPS" />
          <Arrow d="M420 187 L470 187" label="proxy" />
          <Arrow d="M700 150 L750 80" label="SCOUT" />
          <Arrow d="M700 187 L750 187" />
          <Arrow d="M700 224 L750 290" />
          <Arrow d="M105 224 L105 330 L750 330" label="carga directa con URL prefirmada (POST)" dashed />
          {BOXES.map((b) => (
            <g key={b.title}>
              <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={12} fill="#121b33" stroke={b.tone} strokeWidth={1.4} />
              <rect x={b.x} y={b.y} width={5} height={b.h} rx={2} fill={b.tone} />
              <text x={b.x + 18} y={b.y + 30} fontSize={14} fontWeight={600} fill="#e7ecf7">{b.title}</text>
              <text x={b.x + 18} y={b.y + 50} fontSize={11.5} fill="#9fb0d6">{b.sub}</text>
            </g>
          ))}
          <text x={488} y={210} fontSize={11} fill="#c9b8ff">SCOUT → PLANNER → GUARDIAN</text>
          <text x={488} y={228} fontSize={10.5} fill="#9fb0d6">validación · evidencia · aprobación</text>
        </svg>
      </section>

      <section className="grid-3">
        <div className="panel">
          <h2>SCOUT</h2>
          <p className="muted">Bedrock (Converse + tool use con esquema JSON estricto) extrae compromisos, fechas explícitas, prioridad, rol sugerido, dependencias y la evidencia literal. El backend verifica cada fragmento y descarta fechas que no aparecen en el documento.</p>
        </div>
        <div className="panel">
          <h2>PLANNER</h2>
          <p className="muted">Módulo determinista: normaliza roles (no personas), elimina dependencias circulares y calcula el orden de ejecución sin cambiar títulos ni fechas originales.</p>
        </div>
        <div className="panel">
          <h2>GUARDIAN</h2>
          <p className="muted">Módulo determinista y explicable: tareas vencidas, dependencias bloqueadas o rechazadas, conflictos de fechas y requisitos sin fecha. Cada riesgo indica motivo, tareas y recomendación.</p>
        </div>
      </section>

      <section className="panel">
        <h2>Configuración en vivo</h2>
        <dl className="facts">
          <div><dt>API</dt><dd><code>{API_URL}</code></dd></div>
          <div><dt>Motor de IA</dt><dd>{config?.llm_mode === "bedrock" ? `Amazon Bedrock · ${config.bedrock_model_id}` : "Respaldo determinista"}</dd></div>
          <div><dt>Persistencia</dt><dd>{config?.storage_mode === "dynamodb" ? "DynamoDB + S3" : "Memoria (modo local)"}</dd></div>
          <div><dt>Organización</dt><dd>{config?.tenant_id}</dd></div>
        </dl>
        <p className="tiny muted">Seguridad: bucket S3 privado con acceso solo por URL prefirmada, IAM de mínimo privilegio, sin claves en el frontend, contenido de documentos tratado como dato no confiable y aprobación humana obligatoria.</p>
      </section>
    </>
  );
}
