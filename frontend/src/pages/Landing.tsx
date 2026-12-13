import { useState, type MouseEvent } from "react";
import { ArrowRight, Check, FileText, GitBranch, Lock, ScanSearch, ShieldCheck, Sparkles, UserCheck } from "lucide-react";
import { Brand } from "../components/Brand";
import LoginSheet from "./Login";

/** Visual del núcleo de IA: anillos orbitales y flujo documento → tareas. */
function AiVisual() {
  return (
    <div className="ai-visual" aria-hidden="true">
      <svg className="core" viewBox="0 0 720 450">
        <defs>
          <radialGradient id="coreFill" cx="40%" cy="35%" r="70%">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.3" stopColor="#a9c8ff" />
            <stop offset="0.7" stopColor="#7a5af8" />
            <stop offset="1" stopColor="#3f27c4" />
          </radialGradient>
          <radialGradient id="halo" cx="50%" cy="50%" r="50%">
            <stop offset="0" stopColor="#7a5af8" stopOpacity="0.28" />
            <stop offset="1" stopColor="#0a6cff" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="ringStroke" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#0a6cff" stopOpacity="0.55" />
            <stop offset="1" stopColor="#7a5af8" stopOpacity="0.15" />
          </linearGradient>
        </defs>
        <circle cx="360" cy="225" r="200" fill="url(#halo)" />
        <path className="flow-line" d="M150 150 C 240 150, 270 210, 320 222" fill="none" stroke="#0a6cff" strokeOpacity="0.45" strokeWidth="1.5" />
        <path className="flow-line" d="M400 222 C 460 210, 500 120, 580 112" fill="none" stroke="#7a5af8" strokeOpacity="0.45" strokeWidth="1.5" />
        <path className="flow-line" d="M400 232 C 470 250, 500 330, 575 352" fill="none" stroke="#7a5af8" strokeOpacity="0.45" strokeWidth="1.5" />
        <g className="ring r3">
          <circle cx="360" cy="225" r="170" fill="none" stroke="url(#ringStroke)" strokeWidth="1" strokeDasharray="2 10" />
          <circle cx="530" cy="225" r="4" fill="#7a5af8" />
          <circle cx="190" cy="225" r="3" fill="#0a6cff" />
        </g>
        <g className="ring r2">
          <ellipse cx="360" cy="225" rx="128" ry="128" fill="none" stroke="url(#ringStroke)" strokeWidth="1.2" />
          <circle cx="360" cy="97" r="5" fill="#0a6cff" />
          <circle cx="451" cy="316" r="3.5" fill="#7a5af8" />
          <circle cx="250" cy="290" r="3" fill="#0a6cff" fillOpacity="0.6" />
        </g>
        <g className="ring r1">
          <circle cx="360" cy="225" r="86" fill="none" stroke="#0a6cff" strokeOpacity="0.22" strokeWidth="1" />
          <circle cx="446" cy="225" r="4" fill="#ffffff" stroke="#7a5af8" strokeWidth="2" />
          <circle cx="299" cy="164" r="3" fill="#7a5af8" />
        </g>
        <g className="core-glow">
          <circle cx="360" cy="225" r="54" fill="url(#coreFill)" />
          <circle cx="360" cy="225" r="54" fill="none" stroke="#fff" strokeOpacity="0.7" />
          <ellipse cx="344" cy="205" rx="20" ry="11" fill="#fff" fillOpacity="0.55" />
        </g>
      </svg>

      <div className="float-card f1">
        <span className="fi"><FileText size={17} /></span>
        <span><strong>solicitud_cliente.pdf</strong><small>Documento recibido</small></span>
      </div>
      <div className="float-card f2">
        <span className="fi"><Sparkles size={17} /></span>
        <span><strong>3 tareas detectadas</strong><small>Fechas, roles y dependencias</small></span>
      </div>
      <div className="float-card f3">
        <span className="fi"><ShieldCheck size={17} /></span>
        <span><strong>Evidencia verificada</strong><small>Cada tarea cita el documento</small></span>
      </div>
    </div>
  );
}

const AGENTS = [
  { tag: "EXTRAE", name: "SCOUT", icon: ScanSearch,
    text: "Lee correos y PDFs con Amazon Bedrock y propone tareas con fecha, prioridad y la cita exacta que las respalda." },
  { tag: "ORGANIZA", name: "PLANNER", icon: GitBranch,
    text: "Ordena el trabajo: dependencias sin ciclos, orden de ejecución y el rol adecuado para cada tarea." },
  { tag: "PROTEGE", name: "GUARDIAN", icon: ShieldCheck,
    text: "Vigila el plan y te avisa de vencimientos, bloqueos y conflictos de fechas, siempre con evidencia." },
];

const scrollTo = (id: string) => (e: MouseEvent) => {
  e.preventDefault();
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
};

export default function Landing({ onLogin }: { onLogin: () => void }) {
  const [sheet, setSheet] = useState(false);
  const start = () => setSheet(true);

  return (
    <div className="landing">
      <header className="l-nav">
        <Brand size={26} />
        <nav aria-label="Secciones">
          <a href="#agentes" onClick={scrollTo("agentes")}>Agentes</a>
          <a href="#como-funciona" onClick={scrollTo("como-funciona")}>Cómo funciona</a>
          <button className="primary" onClick={start}>Iniciar sesión</button>
        </nav>
      </header>

      <main>
        <section className="hero">
          <span className="brand-word">PROYECTA AI</span>
          <span className="eyebrow"><Sparkles size={14} /> Impulsado por Amazon Bedrock</span>
          <h1>Convierte tus ideas en <span className="gradient-text">soluciones inteligentes</span>.</h1>
          <p className="lead">
            Sube una solicitud de tu cliente y la IA la transforma en un proyecto organizado:
            tareas, fechas y riesgos verificables, siempre con tu aprobación.
          </p>
          <div className="hero-cta">
            <button className="primary lg" onClick={start}>Comenzar <ArrowRight size={18} /></button>
            <a className="btn ghost lg" href="#como-funciona" onClick={scrollTo("como-funciona")}>Ver cómo funciona</a>
          </div>
          <AiVisual />
        </section>

        <section className="band" id="agentes">
          <div className="l-section">
            <div className="head">
              <span className="eyebrow">Tres agentes, un flujo</span>
              <h2>Inteligencia que trabaja contigo, no en tu lugar.</h2>
              <p>Cada propuesta llega con su evidencia. Tú decides qué se convierte en trabajo real.</p>
            </div>
            <div className="agents">
              {AGENTS.map(({ tag, name, icon: Icon, text }) => (
                <article key={name} className="agent">
                  <span className="ai-ic"><Icon size={22} strokeWidth={1.7} /></span>
                  <span className="tag">{tag}</span>
                  <h3>{name}</h3>
                  <p>{text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="l-section" id="como-funciona">
          <div className="head">
            <span className="eyebrow">Cómo funciona</span>
            <h2>De un correo a un plan, en segundos.</h2>
          </div>
          <div className="steps">
            <div className="step"><h3>Sube la solicitud</h3><p>Arrastra un PDF digital o pega el texto del correo de tu cliente.</p></div>
            <div className="step"><h3>Revisa las propuestas</h3><p>La IA extrae tareas con la cita del documento. Apruébalas, edítalas o recházalas.</p></div>
            <div className="step"><h3>Ejecuta con claridad</h3><p>Las tareas aprobadas pasan al tablero y GUARDIAN vigila riesgos por ti.</p></div>
          </div>
          <div className="trust">
            <span><UserCheck size={15} /> Aprobación humana obligatoria</span>
            <span><Check size={15} /> No inventa fechas</span>
            <span><Lock size={15} /> Documentos en S3 privado</span>
          </div>
          <div className="hero-cta">
            <button className="primary lg" onClick={start}>Comenzar <ArrowRight size={18} /></button>
          </div>
        </section>
      </main>

      <footer className="l-footer">PROYECTA AI · Construido en AWS · NovaTech Solutions es una empresa ficticia para la demo.</footer>

      {sheet && <LoginSheet onLogin={onLogin} onClose={() => setSheet(false)} />}
    </div>
  );
}
