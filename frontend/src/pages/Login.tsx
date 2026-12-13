import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, KeyRound, X } from "lucide-react";
import { api, API_URL, writeLocal } from "../api";
import type { User } from "../types";
import { BrandMark } from "../components/Brand";
import { initials } from "../components/Layout";
import { Skeleton, Spinner } from "../components/ui";

/** Hoja de inicio de sesión: código de acceso opcional y selección de usuario de prueba. */
export default function LoginSheet({ onLogin, onClose }: { onLogin: () => void; onClose: () => void }) {
  const [authRequired, setAuthRequired] = useState<boolean | null>(null);
  const [code, setCode] = useState("");
  const [users, setUsers] = useState<User[]>([]);
  const [userId, setUserId] = useState("user-01");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);

  const loadUsers = async () => {
    const list = await api.users();
    setUsers(list);
    if (list.length && !list.some((u) => u.id === userId)) setUserId(list[0].id);
  };

  useEffect(() => {
    api.session("")
      .then(async (s) => {
        setAuthRequired(s.auth_required);
        if (!s.auth_required) await loadUsers();
      })
      .catch(() => setError(`No se pudo conectar con la API (${API_URL}).`));
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    sheetRef.current?.focus();
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const checkCode = async () => {
    setBusy(true);
    setError(null);
    try {
      const s = await api.session(code.trim());
      if (!s.valid) throw new Error("Código de acceso incorrecto.");
      writeLocal("tf.demoKey", code.trim());
      await loadUsers();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const enter = () => {
    writeLocal("tf.user", userId);
    onLogin();
  };

  const needCode = authRequired && users.length === 0;
  const loading = authRequired === null && !error;

  return (
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="login-title" tabIndex={-1} ref={sheetRef}>
        <div className="sheet-head">
          <div>
            <BrandMark size={40} />
            <h2 id="login-title">Bienvenido a PROYECTA AI</h2>
            <p className="muted">Elige con qué perfil quieres entrar al espacio de trabajo.</p>
          </div>
          <button className="ghost icon" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
        </div>

        {loading && (
          <div className="stack" role="status" aria-label="Conectando con la API">
            <Skeleton h={60} r={14} /><Skeleton h={60} r={14} /><Skeleton h={60} r={14} />
          </div>
        )}

        {needCode && (
          <div className="field">
            <label htmlFor="code">Código de acceso</label>
            <div className="row gap">
              <input id="code" type="password" value={code} autoFocus autoComplete="off"
                onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.key === "Enter" && code && checkCode()} />
              <button className="primary" onClick={checkCode} disabled={!code || busy}>
                {busy ? <Spinner /> : <KeyRound size={16} />} Validar
              </button>
            </div>
          </div>
        )}

        {users.length > 0 && (
          <>
            <div className="user-pick" role="radiogroup" aria-label="Usuarios de prueba">
              {users.map((u) => (
                <button key={u.id} role="radio" aria-checked={userId === u.id}
                  className={`user-option ${userId === u.id ? "selected" : ""}`}
                  onClick={() => setUserId(u.id)} onDoubleClick={enter}>
                  <span className="avatar" aria-hidden="true">{initials(u.name)}</span>
                  <span><strong>{u.name}</strong><small>{u.role}</small></span>
                  <Check size={18} className="check" />
                </button>
              ))}
            </div>
            <button className="primary wide lg" onClick={enter}>Entrar <ArrowRight size={18} /></button>
          </>
        )}

        {error && <p className="error-text" role="alert">{error}</p>}
        <p className="tiny muted">Organización de demostración: NovaTech Solutions (empresa ficticia).</p>
      </div>
    </div>
  );
}
