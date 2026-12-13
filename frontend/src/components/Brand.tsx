import { useId } from "react";

/** Marca de PROYECTA AI: "P" con un nodo de IA sobre degradado azul → violeta. */
export function BrandMark({ size = 30, className = "" }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg className={`brand-mark ${className}`} width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id={`pg${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0a6cff" />
          <stop offset="1" stopColor="#7a5af8" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill={`url(#pg${id})`} />
      <path d="M11 23V9.5h6a4.25 4.25 0 0 1 0 8.5h-6" fill="none" stroke="#fff" strokeWidth="2.4"
        strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="22.4" cy="22.6" r="1.9" fill="#fff" />
    </svg>
  );
}

export function Brand({ size = 30 }: { size?: number }) {
  return (
    <span className="brand">
      <BrandMark size={size} />
      <span className="brand-name">PROYECTA<b>AI</b></span>
    </span>
  );
}

/** Esfera de IA pequeña (para el resumen inteligente). */
export function AiOrb({ className = "" }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg className={className} viewBox="0 0 52 52" aria-hidden="true">
      <defs>
        <radialGradient id={`o${id}`} cx="35%" cy="30%" r="75%">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.35" stopColor="#8fb8ff" />
          <stop offset="0.75" stopColor="#7a5af8" />
          <stop offset="1" stopColor="#4b2fd1" />
        </radialGradient>
      </defs>
      <circle cx="26" cy="26" r="24" fill={`url(#o${id})`} className="core-glow" style={{ transformOrigin: "26px 26px" }} />
      <circle cx="26" cy="26" r="24" fill="none" stroke="rgba(255,255,255,.6)" strokeWidth="1" />
    </svg>
  );
}
