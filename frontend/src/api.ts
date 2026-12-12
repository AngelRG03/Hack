import type {
  AppConfig, DocumentItem, EventItem, Project, Proposal, Summary, Task, TaskStatus, User,
} from "./types";

export const API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") || "http://localhost:8000";

function readLocal(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeLocal(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    /* almacenamiento no disponible: la sesión vive solo en memoria */
  }
}

export class ApiError extends Error {
  status: number;
  body: Record<string, unknown>;
  constructor(status: number, message: string, body: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

function headers(extra: Record<string, string> = {}): Record<string, string> {
  const h: Record<string, string> = { ...extra };
  const key = readLocal("tf.demoKey");
  const user = readLocal("tf.user");
  if (key) h["X-Demo-Key"] = key;
  if (user) h["X-User"] = user;
  return h;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: headers(init.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
    });
  } catch {
    throw new ApiError(0, "No se pudo conectar con la API. Revisa tu conexión o la URL configurada.");
  }
  const text = await res.text();
  let body: Record<string, unknown> = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { detail: text };
  }
  if (!res.ok) {
    const detail = body.detail;
    const message = typeof detail === "string" ? detail
      : Array.isArray(detail) ? detail.map((d: { msg?: string }) => d.msg).join("; ")
      : `Error ${res.status}`;
    throw new ApiError(res.status, message, body);
  }
  return body as T;
}

const json = (method: string, data?: unknown): RequestInit => ({ method, body: data === undefined ? undefined : JSON.stringify(data) });

export const api = {
  session: (key: string) =>
    fetch(`${API_URL}/session`, { headers: key ? { "X-Demo-Key": key } : {} })
      .then((r) => r.json() as Promise<{ auth_required: boolean; valid: boolean }>),
  config: () => request<AppConfig>("/config"),
  users: () => request<User[]>("/users"),

  projects: () => request<Project[]>("/projects"),
  createProject: (name: string, description: string) => request<Project>("/projects", json("POST", { name, description })),

  documents: (projectId: string) => request<DocumentItem[]>(`/projects/${projectId}/documents`),
  createTextDocument: (projectId: string, title: string, text: string) =>
    request<DocumentItem>("/documents/text", json("POST", { project_id: projectId, title, text })),
  analyze: (documentId: string, engine?: "bedrock" | "fallback") =>
    request<{ document: DocumentItem; proposals: Proposal[] }>(
      `/documents/${documentId}/analyze${engine ? `?engine=${engine}` : ""}`, { method: "POST" }),

  async uploadFile(projectId: string, file: File): Promise<DocumentItem> {
    const contentType = file.type || (file.name.toLowerCase().endsWith(".txt") ? "text/plain" : "application/pdf");
    const pres = await request<{ document: DocumentItem; upload: { url: string; fields: Record<string, string> } }>(
      "/documents/presign", json("POST", { project_id: projectId, filename: file.name, content_type: contentType, size: file.size }));
    const form = new FormData();
    Object.entries(pres.upload.fields).forEach(([k, v]) => form.append(k, v));
    form.append("file", file); // S3 exige que el archivo sea el último campo
    const local = pres.upload.url.startsWith("/");
    const res = await fetch(local ? `${API_URL}${pres.upload.url}` : pres.upload.url, {
      method: "POST", body: form, headers: local ? headers() : undefined,
    }).catch(() => null);
    if (!res || !res.ok) throw new ApiError(res?.status ?? 0, "No se pudo subir el archivo a S3 (tipo o tamaño no permitido).");
    return pres.document;
  },

  proposals: (projectId: string) => request<Proposal[]>(`/projects/${projectId}/proposals`),
  editProposal: (id: string, data: Partial<Pick<Proposal, "title" | "description" | "due_date" | "priority" | "suggested_role">>) =>
    request<Proposal>(`/proposals/${id}`, json("PATCH", data)),
  approve: (id: string) => request<{ proposal: Proposal; task: Task }>(`/proposals/${id}/approve`, { method: "POST" }),
  reject: (id: string, reason: string) => request<Proposal>(`/proposals/${id}/reject`, json("POST", { reason })),

  tasks: (projectId: string) => request<Task[]>(`/projects/${projectId}/tasks`),
  updateTask: (id: string, data: { status?: TaskStatus; assignee?: string }) => request<Task>(`/tasks/${id}`, json("PATCH", data)),

  summary: (projectId: string) => request<Summary>(`/projects/${projectId}/summary`),
  events: (projectId: string) => request<EventItem[]>(`/projects/${projectId}/events`),
};
