import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Bot, FileSearch, Send, Sparkles, X, AlertCircle } from "lucide-react";
import { askCopilot, conversationQuery, type CopilotAnswer } from "@/lib/api";
import { meQuery } from "@/lib/roles";
import { ProvTag } from "@/components/zenith/ui";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

type AssistantPayload = Omit<CopilotAnswer, "conversation_id" | "reply">;
type Message = { role: "user"; text: string } | { role: "assistant"; text: string; a: AssistantPayload | null };
const CONVERSATION_KEY = "zenith.copilot.conversation";

export function FloatingCopilot() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [conversation, setConversation] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const saved = useQuery(conversationQuery(open ? conversation : null));
  const { data: me } = useQuery(meQuery());

  useEffect(() => {
    const id = localStorage.getItem(CONVERSATION_KEY);
    if (id) setConversation(id);
    else setHydrated(true);
  }, []);
  useEffect(() => {
    if (!hydrated && saved.data) {
      setMessages(saved.data.map((m) => m.role === "user"
        ? { role: "user", text: m.content }
        : { role: "assistant", text: m.content, a: m.payload }));
      setHydrated(true);
    }
    if (!hydrated && saved.isError) {
      localStorage.removeItem(CONVERSATION_KEY);
      setConversation(null);
      setHydrated(true);
    }
  }, [saved.data, saved.isError, hydrated]);
  useEffect(() => { if (open) end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages.length, open]);

  const ask = useMutation({
    mutationFn: (question: string) => askCopilot(question, conversation),
    onSuccess: (answer: CopilotAnswer) => {
      setConversation(answer.conversation_id);
      localStorage.setItem(CONVERSATION_KEY, answer.conversation_id);
      const { conversation_id: _id, reply, ...payload } = answer;
      setMessages((old) => [...old, { role: "assistant", text: reply, a: payload }]);
    },
    onError: (error: Error) => setMessages((old) => [...old, { role: "assistant", text: `I couldn't complete that request: ${error.message}`, a: null }]),
  });

  function send(question = input) {
    const text = question.trim();
    if (!text || ask.isPending) return;
    setMessages((old) => [...old, { role: "user", text }]);
    setInput("");
    ask.mutate(text);
  }
  function newChat() {
    localStorage.removeItem(CONVERSATION_KEY);
    setConversation(null);
    setMessages([]);
    setHydrated(true);
  }

  return (
    <>
      {open && <section aria-label="ZENITH AI copilot" className="fixed bottom-24 right-5 z-[70] flex h-[min(620px,calc(100vh-8rem))] w-[min(420px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl">
        <header className="flex items-center justify-between border-b bg-background px-4 py-3">
          <div className="flex items-center gap-2"><span className="grid h-9 w-9 place-items-center rounded-xl bg-primary/10 text-primary"><Bot className="h-5 w-5"/></span><div><p className="text-sm font-semibold">ZENITH AI</p><p className="text-[11px] text-muted-foreground">Growth copilot · {me?.role ?? "Workspace"}</p></div></div>
          <div className="flex items-center gap-1"><button type="button" onClick={newChat} className="rounded-lg px-2 py-1.5 text-xs text-muted-foreground hover:bg-secondary">New chat</button><button type="button" aria-label="Close AI assistant" onClick={() => setOpen(false)} className="rounded-lg p-2 text-muted-foreground hover:bg-secondary"><X className="h-4 w-4"/></button></div>
        </header>
        <div className="flex-1 space-y-3 overflow-y-auto p-3">
          {!hydrated && <p className="py-6 text-center text-xs text-muted-foreground">Loading conversation…</p>}
          {hydrated && messages.length === 0 && <div className="space-y-3 py-8 text-center"><Sparkles className="mx-auto h-7 w-7 text-primary"/><p className="text-sm font-medium">What would you like to understand?</p><p className="mx-auto max-w-[270px] text-xs text-muted-foreground">Ask about campaign performance, attendee targets, registration pace or what to do next.</p><div className="grid gap-2">{["What is our current expected attendee target?","Which campaign should we scale?","Explain the biggest funnel drop-off."].map((q) => <button type="button" key={q} onClick={() => send(q)} className="rounded-xl border px-3 py-2 text-left text-xs hover:bg-secondary">{q}</button>)}</div></div>}
          {messages.map((message, index) => message.role === "user"
            ? <div key={index} className="ml-8 rounded-2xl bg-primary px-3 py-2.5 text-sm text-primary-foreground"><p className="whitespace-pre-wrap">{message.text}</p></div>
            : <div key={index} className="mr-3 space-y-2 rounded-2xl bg-secondary/70 px-3 py-2.5 text-sm">
                <p className="whitespace-pre-wrap leading-6">{message.text}</p>
                {message.a?.citations?.length ? <div><div className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-muted-foreground"><FileSearch className="h-3 w-3"/> Evidence</div><div className="flex flex-wrap gap-1">{message.a.citations.map((c) => <span key={c.id} title={JSON.stringify(c.args)} className="inline-flex items-center gap-1 rounded-full border bg-card px-2 py-0.5 text-[10px]"><b>{c.id}</b>{c.tool.replace(/_/g, " ")}<ProvTag kind={c.provenance}/></span>)}</div></div> : null}
                {message.a?.assumptions?.length ? <div className="text-xs text-muted-foreground"><b>Assumptions</b><ul className="list-disc pl-4">{message.a.assumptions.map((x, i) => <li key={i}>{x}</li>)}</ul></div> : null}
                {message.a?.missing_data?.length ? <div className="rounded-lg border border-warning/50 p-2 text-xs"><div className="mb-1 flex items-center gap-1 font-semibold text-warning"><AlertCircle className="h-3 w-3"/> Not in the data</div><ul className="list-disc pl-4">{message.a.missing_data.map((x, i) => <li key={i}>{x}</li>)}</ul></div> : null}
                {message.a?.proposed_action ? <p className="rounded-lg border border-dashed p-2 text-xs">Proposed action: {message.a.proposed_action.title}. Open the full AI Assistant to review and confirm it.</p> : null}
              </div>)}
          {ask.isPending && <p className="px-2 text-xs text-muted-foreground">Looking at the latest data…</p>}
          <div ref={end}/>
        </div>
        <form className="border-t p-3" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <div className="flex items-end gap-2"><Textarea rows={2} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} placeholder="Ask a question…" className="max-h-24 min-h-10 resize-none text-sm"/><Button type="submit" size="icon" disabled={!input.trim() || ask.isPending || !hydrated} aria-label="Send message"><Send className="h-4 w-4"/></Button></div>
        </form>
      </section>}
      <button type="button" onClick={() => setOpen((value) => !value)} aria-label={open ? "Close AI assistant" : "Open AI assistant"} className="fixed bottom-5 right-5 z-[71] flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xl transition hover:scale-105 hover:shadow-2xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/30">
        {open ? <X className="h-6 w-6"/> : <Sparkles className="h-6 w-6"/>}
      </button>
    </>
  );
}
