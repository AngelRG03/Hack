import { useEffect, useState } from "react";
import { ArrowRight, KeyRound } from "lucide-react";
import { api, API_URL, writeLocal } from "../api";
import type { User } from "../types";
import { Spinner } from "../components/ui";

export default function Login({ onLogin }: { onLogin: () => void }) {
  const [authRequired, setAuthRequired] = useState<boolean | null>(null);
  const [code, setCode] = useState("");
  const [users, setUsers] = useState<User[]>([]);
  const [userId, setUserId] = useState("user-01");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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

  return (
    <div className="login">
      <div className="login-card">
        <div className="brand big">
          <span className="logo">T</span>
          <div>
            <strong>TEAMFLOW AI</strong>
            <small>De solicitudes dispersas a trabajo trazable</small>
          </div>
        </div>
        <p className="muted">
          Convierte información no estructurada en trabajo organizado y trazable, con supervisión humana.
        </p>

        {authRequired === null && !error && <Spinner label="Conectando con la API…" />}

        {needCode && (
          <div className="field">
            <label htmlFor="code">Código de acceso de la demo</label>
            <div className="row gap">
              <input id="code" type="password" value={code} autoFocus
                onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.key === "Enter" && checkCode()} />
              <button onClick={checkCode} disabled={!code || busy}><KeyRound size={16} /> Validar</button>
            </div>
          </div>
        )}

        {users.length > 0 && (
          <>
            <div className="field">
              <label>Entrar como (usuarios de prueba)</label>
              <div className="user-pick">
                {users.map((u) => (
                  <button key={u.id} className={`user-option ${userId === u.id ? "selected" : ""}`} onClick={() => setUserId(u.id)}>
                    <span className="avatar">{u.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}</span>
                    <span><strong>{u.name}</strong><small>{u.role}</small></span>
                  </button>
                ))}
              </div>
            </div>
            <button className="primary wide" onClick={enter}>Entrar <ArrowRight size={16} /></button>
          </>
        )}

        {error && <p className="error-text">{error}</p>}
        <p className="tiny muted">Organización de demostración: NovaTech Solutions (empresa ficticia).</p>
      </div>
    </div>
  );
}
