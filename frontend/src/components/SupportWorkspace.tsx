"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Bot,
  Brain,
  CheckCircle2,
  Database,
  History,
  Loader2,
  Package,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Terminal,
  User,
  XCircle,
} from "lucide-react";
import { api } from "@/lib/api";
import { ThemeToggle } from "@/components/ThemeToggle";
import type {
  AgentEvent,
  ApprovalPayload,
  HealthResponse,
  KnowledgeDocument,
  MemoryResponse,
  OrderItem,
  RefundRequestItem,
} from "@/types/api";

interface ChatBubble {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
}

type InspectorTab = "trace" | "memory" | "orders" | "knowledge";

const QUICK_PROMPTS = [
  "Where is ORD-1002?",
  "Refund ORD-1002",
  "What is your return policy?",
  "My name is Alex and I prefer Python",
  "What do you know about me?",
];

const INITIAL_BUBBLE: ChatBubble = {
  id: "welcome",
  role: "assistant",
  content:
    'Welcome! I am your Enterprise Multi-Agent Support assistant. Try asking "Where is ORD-1002?", "Refund ORD-1002", or "What is your return policy?".',
};

function eventBadgeClass(kind: string): string {
  switch (kind) {
    case "supervisor":
      return "bg-indigo-500/15 text-indigo-700 border-indigo-500/30 dark:text-indigo-300";
    case "order_agent":
      return "bg-cyan-500/15 text-cyan-700 border-cyan-500/30 dark:text-cyan-300";
    case "policy_agent":
      return "bg-violet-500/15 text-violet-700 border-violet-500/30 dark:text-violet-300";
    case "approval_decision":
      return "bg-emerald-500/15 text-emerald-700 border-emerald-500/30 dark:text-emerald-300";
    case "answer_agent":
      return "bg-sky-500/15 text-sky-700 border-sky-500/30 dark:text-sky-300";
    case "guardrail_blocked":
    case "error":
      return "bg-rose-500/15 text-rose-700 border-rose-500/30 dark:text-rose-300";
    default:
      return "bg-slate-500/15 text-slate-700 border-slate-500/30 dark:text-slate-300";
  }
}

function decisionBadgeClass(decision: string): string {
  switch (decision) {
    case "approved":
      return "bg-emerald-500/15 text-emerald-700 border-emerald-500/30 dark:text-emerald-300";
    case "rejected":
      return "bg-rose-500/15 text-rose-700 border-rose-500/30 dark:text-rose-300";
    case "pending":
      return "bg-amber-500/15 text-amber-700 border-amber-500/30 dark:text-amber-300";
    default:
      return "bg-slate-500/15 text-slate-700 border-slate-500/30 dark:text-slate-300";
  }
}

export function SupportWorkspace() {
  const [threadId, setThreadId] = useState<string | null>(null);
  const [threadLookup, setThreadLookup] = useState("");
  const [messages, setMessages] = useState<ChatBubble[]>([INITIAL_BUBBLE]);
  const [question, setQuestion] = useState("");
  const [sending, setSending] = useState(false);
  const [approving, setApproving] = useState(false);
  const [pendingApproval, setPendingApproval] =
    useState<ApprovalPayload | null>(null);

  const [activeTab, setActiveTab] = useState<InspectorTab>("trace");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [memory, setMemory] = useState<MemoryResponse | null>(null);
  const [refundRequests, setRefundRequests] = useState<RefundRequestItem[]>([]);
  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [knowledge, setKnowledge] = useState<KnowledgeDocument[]>([]);
  const [knowledgeSource, setKnowledgeSource] = useState<string>("pinecone");
  const [loadingInspector, setLoadingInspector] = useState(false);

  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending, pendingApproval]);

  const fetchGlobalData = useCallback(async () => {
    try {
      const h = await api.getHealth();
      setHealth(h);
      setHealthError(null);
    } catch (err) {
      setHealth(null);
      setHealthError(
        err instanceof Error ? err.message : "Backend unreachable"
      );
    }

    const [ordersRes, knowledgeRes] = await Promise.allSettled([
      api.getOrders(),
      api.getKnowledge(),
    ]);

    if (ordersRes.status === "fulfilled") {
      setOrders(ordersRes.value.orders);
    }
    if (knowledgeRes.status === "fulfilled") {
      setKnowledge(knowledgeRes.value.documents);
      setKnowledgeSource(knowledgeRes.value.source);
    }
  }, []);

  const fetchThreadData = useCallback(async (tid: string) => {
    setLoadingInspector(true);
    try {
      const [eventsRes, memoryRes, refundsRes] = await Promise.allSettled([
        api.getEvents(tid),
        api.getMemory(tid),
        api.getRefundRequests(tid),
      ]);

      if (eventsRes.status === "fulfilled") setEvents(eventsRes.value);
      if (memoryRes.status === "fulfilled") setMemory(memoryRes.value);
      if (refundsRes.status === "fulfilled")
        setRefundRequests(refundsRes.value);
    } finally {
      setLoadingInspector(false);
    }
  }, []);

  useEffect(() => {
    fetchGlobalData();
  }, [fetchGlobalData]);

  const handleLoadThread = async (e: React.FormEvent) => {
    e.preventDefault();
    const tid = threadLookup.trim();
    if (!tid) return;

    setLoadingInspector(true);
    try {
      const hist = await api.getHistory(tid);
      setThreadId(tid);
      setPendingApproval(null);
      setMessages(
        hist.length > 0
          ? hist.map((m, idx) => ({
              id: `${tid}-${idx}`,
              role: m.role === "user" ? "user" : "assistant",
              content: m.content,
            }))
          : [
              {
                id: `${tid}-empty`,
                role: "system",
                content: `Loaded case ${tid} (no prior chat messages).`,
              },
            ]
      );
      await fetchThreadData(tid);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "system",
          content: `Could not load thread ${tid}: ${
            err instanceof Error ? err.message : "Unknown error"
          }`,
        },
      ]);
    } finally {
      setLoadingInspector(false);
    }
  };

  const sendPrompt = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    setQuestion("");
    setSending(true);
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: "user", content: trimmed },
    ]);

    try {
      const res = await api.sendChat({
        question: trimmed,
        thread_id: threadId,
      });

      setThreadId(res.thread_id);
      setThreadLookup(res.thread_id);

      if (res.status === "approval_required" && res.approval) {
        setPendingApproval(res.approval);
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            content:
              "A human reviewer must approve this refund request before proceeding.",
          },
        ]);
      } else {
        setPendingApproval(null);
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            content: res.answer ?? "No response available.",
          },
        ]);
      }

      await Promise.all([fetchThreadData(res.thread_id), fetchGlobalData()]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "system",
          content: `Error: ${
            err instanceof Error ? err.message : "Request failed"
          }`,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendPrompt(question);
  };

  const handleDecision = async (approved: boolean) => {
    if (!threadId || approving) return;
    setApproving(true);
    try {
      const res = await api.submitApproval({
        thread_id: threadId,
        approved,
      });
      setPendingApproval(null);
      setMessages((prev) => [
        ...prev,
        {
          id: `d-${Date.now()}`,
          role: "assistant",
          content: res.answer ?? "Decision recorded.",
        },
      ]);
      await Promise.all([fetchThreadData(threadId), fetchGlobalData()]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `de-${Date.now()}`,
          role: "system",
          content: `Approval error: ${
            err instanceof Error ? err.message : "Approval failed"
          }`,
        },
      ]);
    } finally {
      setApproving(false);
    }
  };

  const handleNewCase = () => {
    setThreadId(null);
    setThreadLookup("");
    setPendingApproval(null);
    setEvents([]);
    setMemory(null);
    setRefundRequests([]);
    setMessages([
      {
        id: `new-${Date.now()}`,
        role: "assistant",
        content:
          "Started a new support case. Ask about an order (e.g. ORD-1002), a refund, or a company policy.",
      },
    ]);
  };

  return (
    <div className="relative min-h-screen overflow-x-hidden">
      {/* Ambient gradient backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      >
        <div className="absolute -top-40 -left-32 h-[480px] w-[480px] rounded-full bg-gradient-to-br from-indigo-500/20 via-violet-500/15 to-transparent blur-3xl dark:from-indigo-500/20 dark:via-violet-600/15" />
        <div className="absolute top-1/4 -right-32 h-[440px] w-[440px] rounded-full bg-gradient-to-bl from-cyan-400/20 via-sky-500/15 to-transparent blur-3xl dark:from-cyan-500/15 dark:via-blue-600/10" />
        <div className="absolute -bottom-32 left-1/3 h-[380px] w-[380px] rounded-full bg-gradient-to-tr from-emerald-400/15 via-teal-500/10 to-transparent blur-3xl dark:from-emerald-500/10" />
      </div>

      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/75 backdrop-blur-xl dark:border-slate-800/80 dark:bg-slate-950/75">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 via-violet-600 to-cyan-500 text-white shadow-md shadow-indigo-500/25">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h1 className="bg-gradient-to-r from-slate-900 via-indigo-900 to-violet-800 bg-clip-text text-base font-bold tracking-tight text-transparent sm:text-lg dark:from-white dark:via-indigo-200 dark:to-cyan-200">
                Enterprise Multi-Agent Support
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                LangGraph · AWS Bedrock · Pinecone · NeMo Guardrails
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Health indicator (/api/health) */}
            <button
              type="button"
              onClick={() => void fetchGlobalData()}
              title={
                health
                  ? `Index: ${health.index} | Namespace: ${health.semantic_memory_namespace}`
                  : healthError ?? "Checking backend health"
              }
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white/80 px-3 py-1.5 text-xs font-medium shadow-sm transition hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-900/80 dark:hover:border-indigo-700"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  health?.ok
                    ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.7)]"
                    : healthError
                    ? "bg-rose-500"
                    : "bg-amber-400 animate-pulse"
                }`}
              />
              <span className="text-slate-700 dark:text-slate-200">
                {health?.ok
                  ? "API Online"
                  : healthError
                  ? "API Offline"
                  : "Initializing"}
              </span>
              {health?.index && (
                <span className="hidden rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 md:inline dark:bg-slate-800 dark:text-slate-300">
                  {health.index}
                </span>
              )}
              <RefreshCw className="h-3 w-3 text-slate-400" />
            </button>

            {/* Load existing thread (/api/history/{thread_id}) */}
            <form
              onSubmit={handleLoadThread}
              className="hidden items-center gap-1 rounded-xl border border-slate-200/80 bg-white/80 p-1 shadow-sm sm:flex dark:border-slate-800 dark:bg-slate-900/80"
            >
              <History className="ml-1.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={threadLookup}
                onChange={(e) => setThreadLookup(e.target.value)}
                placeholder="Load thread_id..."
                className="w-32 bg-transparent px-1.5 py-0.5 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
              />
              <button
                type="submit"
                className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-indigo-50 hover:text-indigo-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-indigo-950 dark:hover:text-indigo-300"
              >
                Load
              </button>
            </form>

            <button
              type="button"
              onClick={handleNewCase}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-500 px-3 py-1.5 text-xs font-semibold text-white shadow-sm shadow-indigo-500/25 transition hover:opacity-95 active:scale-[0.99]"
            >
              <Plus className="h-3.5 w-3.5" />
              New Case
            </button>

            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-5 px-4 py-5 sm:px-6 lg:grid-cols-12">
        {/* Left Column: Customer Support Chat */}
        <section className="flex h-[calc(100vh-7.5rem)] min-h-[560px] flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white/80 shadow-xl shadow-slate-200/40 backdrop-blur-xl lg:col-span-7 dark:border-slate-800/80 dark:bg-slate-900/75 dark:shadow-black/30">
          {/* Chat Header */}
          <div className="flex items-center justify-between border-b border-slate-200/70 px-5 py-3.5 dark:border-slate-800/80">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500/15 to-cyan-500/15 text-indigo-600 dark:text-indigo-400">
                <Bot className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Customer Support Console
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {threadId ? (
                    <span>
                      Case ID:{" "}
                      <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px] dark:bg-slate-800">
                        {threadId}
                      </code>
                    </span>
                  ) : (
                    "New conversation — thread ID assigned on first message"
                  )}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="h-3 w-3" />
              Guardrails Active
            </span>
          </div>

          {/* Quick Prompt Chips */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200/60 bg-slate-50/70 px-4 py-2.5 dark:border-slate-800/60 dark:bg-slate-950/40">
            <span className="mr-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Try:
            </span>
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={sending || Boolean(pendingApproval)}
                onClick={() => void sendPrompt(prompt)}
                className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50/60 hover:text-indigo-700 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/60 dark:hover:text-indigo-300"
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Messages */}
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {messages.map((msg) => {
              const isUser = msg.role === "user";
              const isSystem = msg.role === "system";

              if (isSystem) {
                return (
                  <div
                    key={msg.id}
                    className="mx-auto flex max-w-md items-center justify-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-center text-xs text-amber-800 dark:text-amber-200"
                  >
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>{msg.content}</span>
                  </div>
                );
              }

              return (
                <div
                  key={msg.id}
                  className={`flex items-start gap-3 ${
                    isUser ? "flex-row-reverse" : ""
                  }`}
                >
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl shadow-sm ${
                      isUser
                        ? "bg-gradient-to-br from-indigo-600 to-violet-600 text-white"
                        : "border border-slate-200 bg-white text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-cyan-400"
                    }`}
                  >
                    {isUser ? (
                      <User className="h-4 w-4" />
                    ) : (
                      <Bot className="h-4 w-4" />
                    )}
                  </div>
                  <div
                    className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed shadow-sm ${
                      isUser
                        ? "rounded-tr-sm bg-gradient-to-br from-indigo-600 via-violet-600 to-indigo-700 text-white shadow-indigo-500/20"
                        : "rounded-tl-sm border border-slate-200/80 bg-white text-slate-800 dark:border-slate-800 dark:bg-slate-800/90 dark:text-slate-100"
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  </div>
                </div>
              );
            })}

            {sending && (
              <div className="flex items-start gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-cyan-400">
                  <Loader2 className="h-4 w-4 animate-spin" />
                </div>
                <div className="rounded-2xl rounded-tl-sm border border-slate-200/80 bg-white px-4 py-2.5 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/90 dark:text-slate-400">
                  Multi-agent workflow is processing...
                </div>
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          {/* Human-in-the-Loop Approval Banner (/api/approve) */}
          {pendingApproval && (
            <div className="mx-4 mb-3 rounded-2xl border border-amber-500/40 bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-rose-500/10 p-4 backdrop-blur-md">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                    <AlertTriangle className="h-4 w-4" />
                    Human Review Required
                  </div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Order{" "}
                    <span className="font-mono font-bold">
                      {pendingApproval.order_id}
                    </span>{" "}
                    ·{" "}
                    <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                      ${pendingApproval.amount.toFixed(2)}
                    </span>
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {pendingApproval.reason}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={approving}
                    onClick={() => void handleDecision(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:opacity-95 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Approve Refund
                  </button>
                  <button
                    type="button"
                    disabled={approving}
                    onClick={() => void handleDecision(false)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-500/20 disabled:opacity-50 dark:text-rose-300"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Reject
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Input Bar (/api/chat) */}
          <form
            onSubmit={handleSubmit}
            className="border-t border-slate-200/70 bg-white/70 p-3.5 dark:border-slate-800/80 dark:bg-slate-950/50"
          >
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                maxLength={2000}
                disabled={sending || Boolean(pendingApproval)}
                placeholder={
                  pendingApproval
                    ? "Resolve pending human approval above first..."
                    : "Ask about an order, refund, or policy..."
                }
                className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={
                  sending || !question.trim() || Boolean(pendingApproval)
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-500 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-500/20 transition hover:opacity-95 disabled:opacity-50"
              >
                {sending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                <span className="hidden sm:inline">Send</span>
              </button>
            </div>
          </form>
        </section>

        {/* Right Column: Multi-Agent & Backend Endpoints Inspector */}
        <aside className="flex h-[calc(100vh-7.5rem)] min-h-[560px] flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white/80 shadow-xl shadow-slate-200/40 backdrop-blur-xl lg:col-span-5 dark:border-slate-800/80 dark:bg-slate-900/75 dark:shadow-black/30">
          {/* Inspector Tabs */}
          <div className="flex items-center justify-between border-b border-slate-200/70 px-3 py-2.5 dark:border-slate-800/80">
            <div className="grid w-full grid-cols-4 gap-1 rounded-xl bg-slate-100/80 p-1 dark:bg-slate-950/60">
              {(
                [
                  { id: "trace", label: "Trace", icon: Activity },
                  { id: "memory", label: "Memory", icon: Brain },
                  { id: "orders", label: "Orders", icon: Package },
                  { id: "knowledge", label: "Policies", icon: BookOpen },
                ] as const
              ).map(({ id, label, icon: Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition-all ${
                      active
                        ? "bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-500 text-white shadow-sm"
                        : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tab Body */}
          <div className="flex-1 overflow-y-auto p-4">
            {/* TAB 1: Agent Trace (/api/events/{thread_id}) */}
            {activeTab === "trace" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <Terminal className="h-3.5 w-3.5" />
                    Agent Execution Trace
                  </h3>
                  {threadId && (
                    <button
                      type="button"
                      onClick={() => void fetchThreadData(threadId)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${
                          loadingInspector ? "animate-spin" : ""
                        }`}
                      />
                      Refresh
                    </button>
                  )}
                </div>

                {events.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                    Send a message to see live LangGraph supervisor, order,
                    policy, and guardrail events.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {events.map((ev, idx) => (
                      <div
                        key={`${ev.created_at}-${idx}`}
                        className="rounded-xl border border-slate-200/80 bg-white/90 p-3 shadow-sm dark:border-slate-800 dark:bg-slate-950/60"
                      >
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <span
                            className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold ${eventBadgeClass(
                              ev.kind
                            )}`}
                          >
                            {ev.kind}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">
                            {new Date(ev.created_at).toLocaleTimeString()}
                          </span>
                        </div>
                        <pre className="overflow-x-auto rounded-lg bg-slate-50 p-2 font-mono text-[11px] text-slate-700 dark:bg-slate-900 dark:text-slate-300">
                          {JSON.stringify(ev.detail, null, 2)}
                        </pre>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: Memory & Refund Requests (/api/memory/{thread_id}, /api/refund-requests/{thread_id}) */}
            {activeTab === "memory" && (
              <div className="space-y-5">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <Brain className="h-3.5 w-3.5" />
                      Thread Semantic Memory
                    </h3>
                    {memory && (
                      <span className="rounded-md bg-indigo-500/10 px-2 py-0.5 font-mono text-[10px] text-indigo-700 dark:text-indigo-300">
                        {memory.namespace}
                      </span>
                    )}
                  </div>

                  {!memory || Object.keys(memory.facts).length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                      No explicit facts stored for this thread yet. Try saying{" "}
                      <span className="font-medium">
                        &ldquo;My name is Alex and I prefer Python&rdquo;
                      </span>
                      .
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-2">
                      {Object.entries(memory.facts).map(([key, value]) => (
                        <div
                          key={key}
                          className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-white/90 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/60"
                        >
                          <span className="font-mono text-xs font-medium text-slate-500 dark:text-slate-400">
                            {key}
                          </span>
                          <span className="rounded-lg bg-gradient-to-r from-indigo-500/10 to-cyan-500/10 px-2.5 py-1 text-xs font-semibold text-indigo-700 dark:text-cyan-300">
                            {value}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2.5">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <Database className="h-3.5 w-3.5" />
                    Refund Requests Audit
                  </h3>
                  {refundRequests.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                      No refund requests recorded in this thread.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {refundRequests.map((req) => (
                        <div
                          key={req.id}
                          className="rounded-xl border border-slate-200/80 bg-white/90 p-3 dark:border-slate-800 dark:bg-slate-950/60"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                              {req.order_id}
                            </span>
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${decisionBadgeClass(
                                req.decision
                              )}`}
                            >
                              {req.decision}
                            </span>
                          </div>
                          <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                            <span>Amount: ${req.amount.toFixed(2)}</span>
                            <span className="font-mono text-[10px]">
                              {new Date(req.created_at).toLocaleString()}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: Orders (/api/orders) */}
            {activeTab === "orders" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <Package className="h-3.5 w-3.5" />
                    Demo Orders ({orders.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => void fetchGlobalData()}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Refresh
                  </button>
                </div>

                {orders.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                    No orders loaded. Ensure the FastAPI backend is running.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {orders.map((order) => (
                      <div
                        key={order.id}
                        className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-white/90 p-3 transition hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-indigo-700"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                              {order.id}
                            </span>
                            {order.refunded && (
                              <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                Refunded
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {order.status} · ${order.amount.toFixed(2)}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={sending || Boolean(pendingApproval)}
                            onClick={() =>
                              void sendPrompt(`Where is ${order.id}?`)
                            }
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-indigo-950 dark:hover:text-indigo-300"
                          >
                            Track
                          </button>
                          <button
                            type="button"
                            disabled={
                              sending ||
                              Boolean(pendingApproval) ||
                              order.refunded
                            }
                            onClick={() =>
                              void sendPrompt(`Refund ${order.id}`)
                            }
                            className="rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-2.5 py-1 text-[11px] font-medium text-white transition hover:opacity-90 disabled:opacity-40"
                          >
                            Refund
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: Knowledge Base (/api/knowledge) */}
            {activeTab === "knowledge" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <BookOpen className="h-3.5 w-3.5" />
                    Policy Knowledge Base ({knowledge.length})
                  </h3>
                  <span className="rounded-md bg-violet-500/10 px-2 py-0.5 font-mono text-[10px] text-violet-700 dark:text-violet-300">
                    source: {knowledgeSource}
                  </span>
                </div>

                {knowledge.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                    No policy documents loaded. Ensure the FastAPI backend is
                    running.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {knowledge.map((doc) => (
                      <div
                        key={doc.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white/90 p-3 transition hover:border-violet-300 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-violet-700"
                      >
                        <div className="min-w-0">
                          <span className="font-mono text-[10px] text-slate-400">
                            {doc.id}
                          </span>
                          <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                            {doc.title}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={sending || Boolean(pendingApproval)}
                          onClick={() =>
                            void sendPrompt(
                              `Explain the policy on ${doc.title}`
                            )
                          }
                          className="shrink-0 rounded-lg border border-violet-500/30 bg-violet-500/10 px-2.5 py-1 text-[11px] font-medium text-violet-700 transition hover:bg-violet-500/20 disabled:opacity-50 dark:text-violet-300"
                        >
                          Ask
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      </main>
    </div>
  );
}
