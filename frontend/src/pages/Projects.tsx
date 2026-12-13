import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { FolderKanban, Plus } from "lucide-react";
import { api } from "../api";
import { useApp } from "../AppContext";
import { Badge, formatDate, PageHeader } from "../components/ui";

export default function Projects() {
  const { projects, projectId, setProjectId, refreshProjects, notify } = useApp();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const create = async () => {
    setBusy(true);
    try {
      const p = await api.createProject(name.trim(), description.trim());
      await refreshProjects();
      setProjectId(p.id);
      setName("");
      setDescription("");
      notify(`Proyecto «${p.name}» creado`);
      navigate("/inbox");
    } catch (e) {
      notify((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="Proyectos" subtitle="Crea o selecciona el proyecto al que pertenecen las solicitudes." />
      <section className="panel">
        <div className="panel-head"><h2>Nuevo proyecto</h2></div>
        <div className="row gap wrap">
          <input className="grow" placeholder="Nombre (p. ej. NovaTech — Licenciamiento)" value={name} onChange={(e) => setName(e.target.value)} />
          <input className="grow" placeholder="Descripción breve" value={description} onChange={(e) => setDescription(e.target.value)} />
          <button className="primary" disabled={name.trim().length < 2 || busy} onClick={create}><Plus size={16} /> Crear</button>
        </div>
      </section>
      <div className="cards">
        {projects.map((p) => (
          <article key={p.id} className={`card project ${p.id === projectId ? "selected" : ""}`}
            onClick={() => { setProjectId(p.id); navigate("/"); }}>
            <header className="row gap"><FolderKanban size={18} /><h3>{p.name}</h3></header>
            <p className="muted">{p.description || "Sin descripción"}</p>
            <div className="row gap wrap">
              <Badge tone="green" label={p.status === "ACTIVE" ? "Activo" : p.status} />
              <Badge tone="blue" label={`${p.open_tasks ?? 0} tareas abiertas`} />
              <Badge tone="amber" label={`${p.pending_proposals ?? 0} por aprobar`} />
              <span className="tiny muted">Creado {formatDate(p.created_at)}</span>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
