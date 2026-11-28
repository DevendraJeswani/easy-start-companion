import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AlertCircle, Bot, Check, FileSearch, Send, ShieldAlert, X } from "lucide-react";
import { approveProposal, askCopilot, conversationQuery, rejectProposal, type CopilotAnswer } from "@/lib/api";
import { canEdit, meQuery } from "@/lib/roles";
import { PageHeader, ProvTag } from "@/components/zenith/ui";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/_authenticated/assistant")({
  head: () => ({
    meta: [
      { title: "AI Assistant · ZENITH Growth Center" },
      { name: "description", content: "AI Assistant for the ZENITH growth campaign." },
      { property: "og:title", content: "AI Assistant · ZENITH Growth Center" },
      { property: "og:description", content: "AI Assistant for the ZENITH growth campaign." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AssistantPage,
});

type Item = { role: "user"; text: string } | { role: "assistant"; text: string; a: Omit<CopilotAnswer, "conversation_id" | "reply"> | null };
const SUGGESTED = [
  "What was the show-up rate and how is it defined?",
  "Compare paid channels against partner channels on cost per attendee.",
  "We are at 44% registered at G2 against the 51% curve. What should we do?",
  "Which campaign should we scale and which should we cut?",
  "Which college sent the most attendees?",
];
const KEY = "zenith.copilot.conversation";

function AssistantPage() {
  const qc = useQueryClient();
  const { data: me } = useQuery(meQuery());
  const [conv, setConv] = useState<string | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [input, setInput] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => { const c = localStorage.getItem(KEY); if (c) setConv(c); else setHydrated(true); }, []);
  const saved = useQuery(conversationQuery(conv));
  useEffect(() => {
    if (!hydrated && saved.data) { setItems(saved.data.map((m) => (m.role === "user" ? { role: "user", text: m.content } : { role: "assistant", text: m.content, a: m.payload }))); setHydrated(true); }
    if (!hydrated && saved.isError) { localStorage.removeItem(KEY); setConv(null); setHydrated(true); }
  }, [saved.data, saved.isError, hydrated]);
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: "smooth" }); }, [items.length]);

  const ask = useMutation({
    mutationFn: (q: string) => askCopilot(q, conv),
    onSuccess: (r) => { setConv(r.conversation_id); localStorage.setItem(KEY, r.conversation_id); const { conversation_id: _c, reply, ...a } = r; setItems((x) => [...x, { role: "assistant", text: reply, a }]); },
    onError: (e: Error) => setItems((x) => [...x, { role: "assistant", text: `Sorry, I could not answer: ${e.message}`, a: null }]),
  });
  function send(q: string) { const t = q.trim(); if (!t || ask.isPending) return; setItems((x) => [...x, { role: "user", text: t }]); setInput(""); ask.mutate(t); }
  function reset() { localStorage.removeItem(KEY); setConv(null); setItems([]); }

  return (
    <div className="mx-auto flex h-[calc(100vh-8rem)] max-w-4xl flex-col">
      <PageHeader title="AI Assistant" subtitle="Grounded growth copilot: every number comes from a database tool call. It separates evidence from assumptions and says when the data cannot answer." action={items.length > 0 ? <Button variant="outline" size="sm" onClick={reset}>New chat</Button> : undefined} />
      <div className="flex-1 space-y-4 overflow-y-auto rounded-2xl border bg-card p-4">
        {items.length === 0 && (
          <div className="space-y-3 py-6 text-center">
            <Bot className="mx-auto h-8 w-8 text-primary" />
            <p className="text-sm text-muted-foreground">Ask about 2025 results, campaigns, the 2027 plan, gates, or ask for a recommendation. Role: <b>{me?.role}</b>{canEdit(me?.role) ? " (you can confirm its proposed actions)" : " (you can ask, but an Admin or Manager must confirm any action)"}.</p>
            <div className="flex flex-wrap justify-center gap-2">{SUGGESTED.map((s) => <button key={s} type="button" onClick={() => send(s)} className="rounded-full border px-3 py-1.5 text-xs hover:bg-secondary">{s}</button>)}</div>
          </div>
        )}
        {items.map((m, i) => m.role === "user"
          ? <div key={i} className="ml-auto max-w-[80%] rounded-2xl bg-navy px-4 py-2.5 text-sm text-navy-foreground">{m.text}</div>
          : <Answer key={i} text={m.text} a={m.a} canConfirm={canEdit(me?.role)} onDone={() => { for (const k of ["proposals", "tasks", "activity", "budget", "pace_vs_target", "gate_status"]) qc.invalidateQueries({ queryKey: [k] }); }} />)}
        {ask.isPending && <div className="text-sm text-muted-foreground">Looking at the data…</div>}
        <div ref={bottom} />
      </div>
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); send(input); }}>
        <Textarea rows={2} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }} placeholder="Ask a question…" className="resize-none" />
        <Button type="submit" disabled={ask.isPending || !input.trim()}><Send className="h-4 w-4" /></Button>
      </form>
    </div>
  );
}

function Answer({ text, a, canConfirm, onDone }: { text: string; a: Item extends infer T ? (T extends { role: "assistant"; a: infer A } ? A : never) : never; canConfirm: boolean; onDone: () => void }) {
  const [state, setState] = useState<"idle" | "approved" | "rejected">("idle");
  const approve = useMutation({ mutationFn: (id: string) => approveProposal(id), onSuccess: () => { setState("approved"); toast.success("Approved: change applied, task created and logged"); onDone(); }, onError: (e: Error) => toast.error(e.message) });
  const reject = useMutation({ mutationFn: (id: string) => rejectProposal(id), onSuccess: () => { setState("rejected"); onDone(); }, onError: (e: Error) => toast.error(e.message) });
  const pa = a?.proposed_action;
  return (
    <div className="max-w-[92%] space-y-3 rounded-2xl bg-secondary/60 p-4 text-sm">
      <p className="whitespace-pre-wrap leading-relaxed">{text}</p>
      {a && a.citations.length > 0 && (
        <div><div className="mb-1 flex items-center gap-1 text-xs font-semibold text-muted-foreground"><FileSearch className="h-3.5 w-3.5" /> Evidence</div>
          <div className="flex flex-wrap gap-1.5">{a.citations.map((c) => <span key={c.id} title={JSON.stringify(c.args)} className="inline-flex items-center gap-1.5 rounded-full border bg-card px-2 py-0.5 text-xs"><b>{c.id}</b> {c.tool.replace(/_/g, " ")} <ProvTag kind={c.provenance} /></span>)}</div></div>
      )}
      {a && a.assumptions.length > 0 && (<div><div className="mb-1 text-xs font-semibold text-muted-foreground">Assumptions</div><ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">{a.assumptions.map((x, i) => <li key={i}>{x}</li>)}</ul></div>)}
      {a && a.missing_data.length > 0 && (<div className="rounded-lg border border-warning/50 bg-warning-soft p-2.5 text-xs"><div className="mb-1 flex items-center gap-1 font-semibold text-warning"><AlertCircle className="h-3.5 w-3.5" /> Not in the data</div><ul className="list-disc pl-5 text-foreground">{a.missing_data.map((x, i) => <li key={i}>{x}</li>)}</ul></div>)}
      {pa && (
        <div className="rounded-xl border-2 border-dashed border-primary/40 bg-card p-3">
          <div className="flex items-center gap-2 font-semibold"><ShieldAlert className="h-4 w-4 text-primary" /> Proposed action (pending)</div>
          <div className="mt-1">{pa.title}</div>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-secondary/50 p-2 text-xs">{JSON.stringify(pa.payload, null, 1)}</pre>
          {state === "approved" ? <div className="mt-2 flex items-center gap-1 text-success"><Check className="h-4 w-4" /> Approved and logged. See Tasks.</div>
            : state === "rejected" ? <div className="mt-2 flex items-center gap-1 text-muted-foreground"><X className="h-4 w-4" /> Rejected.</div>
            : canConfirm ? <div className="mt-3 flex gap-2"><Button size="sm" onClick={() => approve.mutate(pa.proposal_id)} disabled={approve.isPending}><Check className="h-4 w-4" /> Confirm</Button><Button size="sm" variant="outline" onClick={() => reject.mutate(pa.proposal_id)}>Reject</Button></div>
            : <p className="mt-2 text-xs text-muted-foreground">Only an Admin or Manager can confirm this. It is waiting in Tasks → AI proposals.</p>}
        </div>
      )}
    </div>
  );
}
