export type Priority = "HIGH" | "MEDIUM" | "LOW";
export type ProposalStatus = "PENDING_APPROVAL" | "APPROVED" | "REJECTED";
export type TaskStatus = "TODO" | "IN_PROGRESS" | "BLOCKED" | "DONE";

export interface User {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  status: string;
  created_at: string;
  open_tasks?: number;
  pending_proposals?: number;
}

export interface DocumentItem {
  id: string;
  project_id: string;
  filename: string;
  content_type: string;
  size: number;
  source: "upload" | "text";
  status: "UPLOADING" | "UPLOADED" | "ANALYZED" | "FAILED" | "NEEDS_OCR";
  uploaded_at: string;
  uploaded_by?: string;
  summary?: string;
  reference_date?: string | null;
  missing_information?: string[];
  proposals_count?: number;
  truncated?: boolean;
  error?: string | null;
  analysis?: { engine: string; model_id: string; latency_ms?: number; input_tokens?: number; output_tokens?: number };
  analyzed_at?: string;
}

export interface Proposal {
  id: string;
  project_id: string;
  source_doc_id: string;
  source_filename: string;
  ref: string;
  title: string;
  description: string;
  due_date: string | null;
  due_date_text: string | null;
  priority: Priority;
  suggested_role: string | null;
  role_reason?: string;
  evidence: string;
  evidence_verified: boolean;
  confidence: number;
  depends_on: string[];
  dependency_reason?: string | null;
  execution_order: number;
  engine: string;
  status: ProposalStatus;
  created_at: string;
  decided_by?: string;
  decided_at?: string;
  reject_reason?: string;
  edited?: boolean;
  task_id?: string;
}

export interface Task {
  id: string;
  project_id: string;
  proposal_id: string;
  title: string;
  description: string;
  assignee: string | null;
  role: string | null;
  due_date: string | null;
  priority: Priority;
  status: TaskStatus;
  evidence: string;
  source_filename: string;
  dependencies: { proposal_id: string; task_id: string | null; title: string; status: string }[];
  created_at: string;
  approved_by?: string;
}

export interface Risk {
  id: string;
  type: string;
  severity: "HIGH" | "MEDIUM" | "LOW";
  title: string;
  reason: string;
  affected: { id: string; kind: string; title: string }[];
  evidence: string;
  recommendation: string;
}

export interface EventItem {
  id: string;
  actor: string;
  action: string;
  entity_id: string;
  project_id: string;
  timestamp: string;
  details: Record<string, unknown>;
}

export interface Summary {
  project: Project;
  counts: {
    documents: number;
    documents_analyzed: number;
    proposals_pending: number;
    proposals_approved: number;
    proposals_rejected: number;
    tasks_open: number;
    tasks_by_status: Record<TaskStatus, number>;
    risks: number;
    risks_high: number;
  };
  risks: Risk[];
  recent_activity: EventItem[];
}

export interface AppConfig {
  tenant_id: string;
  llm_mode: string;
  bedrock_model_id: string | null;
  storage_mode: string;
  auth_required: boolean;
  max_upload_bytes: number;
  user: User;
}
