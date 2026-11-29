import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Bot, Send, Sparkles, X } from "lucide-react";
import { askCopilot, type CopilotAnswer } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

type Message = { role: "user" | "assistant"; text: string };
const CONVERSATION_KEY = "zenith.copilot.floating.conversation";

export function FloatingCopilot() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [conversation, setConversation] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { setConversation(localStorage.getItem(CONVERSATION_KEY)); }, []);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages, open]);

  const ask = useMutation({
    mutationFn: (question: string) => askCopilot(question, conversation),
    onSuccess: (answer: CopilotAnswer) => {
      setConversation(answer.conversation_id);
      localStorage.setItem(CONVERSATION_KEY, answer.conversation_id);
      setMessages((old) => [...old, { role: "assistant", text: answer.reply }]);
    },
    onError: (error: Error) => setMessages((old) => [...old, { role: "assistant", text: `I couldn't complete that request: ${error.message}` }]),
  });

  function send() {
    const question = input.trim();
    if (!question || ask.isPending) return;
    setMessages((old) => [...old, { role: "user", text: question }]);
    setInput("");
    ask.mutate(question);
  }

  return (
    <>
      {open && <section aria-label="ZENITH AI copilot" className="fixed bottom-24 right-5 z-[70] flex h-[min(560px,calc(100vh-8rem))] w-[min(390px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl">
        <header className="flex items-center justify-between border-b bg-background px-4 py-3">
          <div className="flex items-center gap-2"><span className="grid h-9 w-9 place-items-center rounded-xl bg-primary/10 text-primary"><Bot className="h-5 w-5"/></span><div><p className="text-sm font-semibold">ZENITH AI</p><p className="text-[11px] text-muted-foreground">Growth copilot · Data-grounded</p></div></div>
          <button type="button" aria-label="Close AI assistant" onClick={() => setOpen(false)} className="rounded-lg p-2 text-muted-foreground hover:bg-secondary"><X className="h-4 w-4"/></button>
        </header>
        <div className="flex-1 space-y-3 overflow-y-auto p-3">
          {messages.length === 0 && <div className="space-y-3 py-8 text-center"><Sparkles className="mx-auto h-7 w-7 text-primary"/><p className="text-sm font-medium">What would you like to understand?</p><p className="mx-auto max-w-[270px] text-xs text-muted-foreground">Ask about campaign performance, attendee targets, registration pace or what to do next.</p><div className="grid gap-2">{["How are we tracking against the 2027 target?","Which campaign should we scale?","Explain the biggest funnel drop-off."].map((q) => <button type="button" key={q} onClick={() => { setInput(q); }} className="rounded-xl border px-3 py-2 text-left text-xs hover:bg-secondary">{q}</button>)}</div></div>}
          {messages.map((message, index) => <div key={index} className={message.role === "user" ? "ml-8 rounded-2xl bg-primary px-3 py-2.5 text-sm text-primary-foreground" : "mr-5 rounded-2xl bg-secondary/70 px-3 py-2.5 text-sm leading-6"}><p className="whitespace-pre-wrap">{message.text}</p></div>)}
          {ask.isPending && <p className="px-2 text-xs text-muted-foreground">Checking the latest data…</p>}
          <div ref={end}/>
        </div>
        <form className="border-t p-3" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <div className="flex items-end gap-2"><Textarea rows={2} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} placeholder="Ask anything about ZENITH…" className="max-h-24 min-h-10 resize-none text-sm"/><Button type="submit" size="icon" disabled={!input.trim() || ask.isPending} aria-label="Send message"><Send className="h-4 w-4"/></Button></div>
        </form>
      </section>}
      <button type="button" onClick={() => setOpen((value) => !value)} aria-label={open ? "Close AI assistant" : "Open AI assistant"} className="fixed bottom-5 right-5 z-[71] flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xl transition hover:scale-105 hover:shadow-2xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/30">
        {open ? <X className="h-6 w-6"/> : <Sparkles className="h-6 w-6"/>}
      </button>
    </>
  );
}
