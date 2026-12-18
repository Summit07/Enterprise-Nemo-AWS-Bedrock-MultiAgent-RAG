export interface ApprovalPayload {
  type: string;
  request_id: string;
  order_id: string;
  amount: number;
  reason: string;
}

export interface ChatResponse {
  thread_id: string;
  status: "completed" | "approval_required";
  answer?: string;
  approval?: ApprovalPayload;
}

export interface ChatRequest {
  question: string;
  thread_id?: string | null;
}

export interface ApprovalRequest {
  thread_id: string;
  approved: boolean;
}

export interface HealthResponse {
  ok: boolean;
  index: string;
  semantic_memory_namespace: string;
}

export interface AgentEvent {
  kind: string;
  detail: Record<string, unknown>;
  created_at: string;
}

export interface HistoryMessage {
  role: "user" | "assistant" | string;
  content: string;
}

export interface MemoryResponse {
  thread_id: string;
  facts: Record<string, string>;
  namespace: string;
  index: string;
}

export interface RefundRequestItem {
  id: string;
  order_id: string;
  decision: string;
  amount: number;
  created_at: string;
  decided_at: string | null;
}

export interface OrderItem {
  id: string;
  status: string;
  amount: number;
  refunded: boolean;
}

export interface OrdersResponse {
  orders: OrderItem[];
}

export interface KnowledgeDocument {
  id: string;
  title: string;
}

export interface KnowledgeResponse {
  documents: KnowledgeDocument[];
  source: string;
}
