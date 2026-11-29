import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Bot, Check, Plus, X, Info, ArrowRightLeft, ClipboardList } from "lucide-react";
import { activityQuery, approveProposal, createTask, planItemsQuery, profilesQuery, proposalsQuery, rejectProposal, tasksQuery, updateTaskStatus, type Proposal, type Task } from "@/lib/api";
import { canEdit, meQuery } from "@/lib/roles";
import { PageHeader, Panel, ProvTag } from "@/components/zenith/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/_authenticated/tasks")({
  head: () => ({
    meta: [
      { title: "Tasks · ZENITH Growth Center" },
      { name: "description", content: "Tasks for the ZENITH growth campaign." },
      { property: "og:title", content: "Tasks · ZENITH Growth Center" },
      { property: "og:description", content: "Tasks for the ZENITH growth campaign." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TasksPage,
});

const STATUSES: Task["status"][] = ["todo", "in_progress", "blocked", "done"];
const LABEL: Record<string, string> = { todo: "To do", in_progress: "In progress", blocked: "Blocked", done: "Done" };

function TasksPage() {
  const { data: me } = useQuery(meQuery());
  const editor = canEdit(me?.role);
  const proposals = useQuery(proposalsQuery());
  const pending = (proposals.data ?? []).filter((p) => p.status === "pending").length;
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader title="Tasks" subtitle={editor ? "Create and assign tasks, and approve AI-suggested actions." : "Read-only. You can update the status of tasks assigned to you."} />
      <Tabs defaultValue="tasks">
        <TabsList>
          <TabsTrigger value="tasks">Tasks</TabsTrigger>
          <TabsTrigger value="proposals">AI proposals{pending > 0 && <span className="ml-2 rounded-full bg-primary px-1.5 text-[10px] text-primary-foreground">{pending}</span>}</TabsTrigger>
          <TabsTrigger value="activity">Activity log</TabsTrigger>
        </TabsList>
        <TabsContent value="tasks"><TaskList editor={editor} meId={me?.id} /></TabsContent>
        <TabsContent value="proposals"><Proposals editor={editor} /></TabsContent>
        <TabsContent value="activity"><ActivityLog /></TabsContent>
      </Tabs>
    </div>
  );
}

function TaskList({ editor, meId }: { editor: boolean; meId: string | undefined }) {
  const qc = useQueryClient();
  const tasks = useQuery(tasksQuery());
  const profiles = useQuery(profilesQuery());
  const [filter, setFilter] = useState<"all" | "mine" | "overdue" | Task["status"]>("all");
  const [open, setOpen] = useState(false);
  const who = (id: string | null) => profiles.data?.find((p) => p.id === id)?.email ?? "Unassigned";
  const today = new Date().toISOString().slice(0, 10);
  const rows = (tasks.data ?? []).filter((t) => filter === "all" ? true : filter === "mine" ? t.assigned_to === meId : filter === "overdue" ? !!t.due_date && t.due_date < today && t.status !== "done" : t.status === filter);
  const upd = useMutation({
    mutationFn: ({ id, status }: { id: string; status: Task["status"] }) => updateTaskStatus(id, status),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["tasks"] }); qc.invalidateQueries({ queryKey: ["activity"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Panel title="All tasks" action={<div className="flex items-center gap-2">
      <Select value={filter} onValueChange={(v) => setFilter(v as typeof filter)}><SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="all">All</SelectItem><SelectItem value="mine">Assigned to me</SelectItem><SelectItem value="overdue">Overdue</SelectItem>{STATUSES.map((s) => <SelectItem key={s} value={s}>{LABEL[s]}</SelectItem>)}</SelectContent></Select>
      {editor && <Button size="sm" onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> New task</Button>}</div>}>
      {tasks.isLoading ? <p className="text-muted-foreground">Loading…</p> : rows.length === 0 ? <p className="text-sm text-muted-foreground">No tasks yet.</p> : (
        <table className="w-full text-sm">
          <thead><tr className="text-left text-muted-foreground"><th className="py-2">Task</th><th>Assignee</th><th>Due</th><th>Priority</th><th>Status</th></tr></thead>
          <tbody>{rows.map((t) => {
            const mine = t.assigned_to === meId, canChange = editor || mine;
            return (
              <tr key={t.id} className="border-t align-top">
                <td className="py-2.5"><div className="font-medium">{t.title} {t.source === "ai" && <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[10px] font-semibold"><Bot className="h-3 w-3" /> AI-suggested</span>}</div>{t.description && <div className="text-xs text-muted-foreground">{t.description}</div>}</td>
                <td className="text-muted-foreground">{who(t.assigned_to)}</td>
                <td className={t.due_date && t.due_date < today && t.status !== "done" ? "font-semibold text-destructive" : ""}>{t.due_date ?? "–"}</td>
                <td className="capitalize">{t.priority}</td>
                <td>{canChange ? (
                  <Select value={t.status} onValueChange={(v) => upd.mutate({ id: t.id, status: v as Task["status"] })}><SelectTrigger className="h-8 w-36"><SelectValue /></SelectTrigger><SelectContent>{STATUSES.map((s) => <SelectItem key={s} value={s}>{LABEL[s]}</SelectItem>)}</SelectContent></Select>
                ) : <span>{LABEL[t.status]}</span>}</td>
              </tr>
            );
          })}</tbody>
        </table>
      )}
      <NewTaskDialog open={open} onClose={() => setOpen(false)} />
    </Panel>
  );
}

function NewTaskDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const profiles = useQuery(profilesQuery());
  const items = useQuery(planItemsQuery());
  const [f, setF] = useState({ title: "", description: "", due_date: "", assigned_to: "", priority: "medium", plan_item_id: "" });
  const m = useMutation({
    mutationFn: () => createTask({ title: f.title.trim(), description: f.description || null, due_date: f.due_date || null, assigned_to: f.assigned_to || null, priority: f.priority, plan_item_id: f.plan_item_id || null } as never),
    onSuccess: () => { toast.success("Task created"); qc.invalidateQueries({ queryKey: ["tasks"] }); qc.invalidateQueries({ queryKey: ["activity"] }); setF({ title: "", description: "", due_date: "", assigned_to: "", priority: "medium", plan_item_id: "" }); onClose(); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>New task</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <Input placeholder="Title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
          <Textarea placeholder="Why and what done looks like" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Input type="date" value={f.due_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} />
            <Select value={f.priority} onValueChange={(v) => setF({ ...f, priority: v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{["low", "medium", "high"].map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent></Select>
            <Select value={f.assigned_to} onValueChange={(v) => setF({ ...f, assigned_to: v })}><SelectTrigger><SelectValue placeholder="Assignee" /></SelectTrigger><SelectContent>{(profiles.data ?? []).map((p) => <SelectItem key={p.id} value={p.id}>{p.email}</SelectItem>)}</SelectContent></Select>
            <Select value={f.plan_item_id} onValueChange={(v) => setF({ ...f, plan_item_id: v })}><SelectTrigger><SelectValue placeholder="Plan line (optional)" /></SelectTrigger><SelectContent>{(items.data ?? []).map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent></Select>
          </div>
        </div>
        <DialogFooter><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={() => m.mutate()} disabled={!f.title.trim() || m.isPending}>Create</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Proposals({ editor }: { editor: boolean }) {
  const qc = useQueryClient();
  const proposals = useQuery(proposalsQuery());
  const refresh = () => { for (const k of ["proposals", "tasks", "activity", "budget"]) qc.invalidateQueries({ queryKey: [k] }); };
  const approve = useMutation({ mutationFn: (id: string) => approveProposal(id), onSuccess: () => { toast.success("Approved: change applied and task created"); refresh(); }, onError: (e: Error) => toast.error(e.message) });
  const reject = useMutation({ mutationFn: (id: string) => rejectProposal(id), onSuccess: () => { toast.success("Rejected"); refresh(); }, onError: (e: Error) => toast.error(e.message) });
  const render = (p: Proposal) => (
    <div key={p.id} className="rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><div className="font-semibold">{p.title}</div><div className="text-xs text-muted-foreground">{new Date(p.created_at).toLocaleString()} · {p.kind.replace("_", " ")}</div></div>
        {p.status === "pending" ? (editor ? <div className="flex gap-2"><Button size="sm" onClick={() => approve.mutate(p.id)} disabled={approve.isPending}><Check className="h-4 w-4" /> Approve</Button><Button size="sm" variant="outline" onClick={() => reject.mutate(p.id)}><X className="h-4 w-4" /> Reject</Button></div> : <span className="text-xs text-muted-foreground">Needs an Admin or Manager</span>)
          : <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${p.status === "approved" ? "bg-success-soft text-success" : "bg-secondary"}`}>{p.status}</span>}
      </div>
      {p.rationale && <p className="mt-2 text-sm text-muted-foreground">{p.rationale}</p>}
      {p.kind === "reallocate_budget" && <div className="mt-3 rounded-lg bg-secondary/50 p-3 text-sm"><div className="flex items-center gap-2 font-medium"><ArrowRightLeft className="h-4 w-4 text-primary" /> Budget reallocation request</div><p className="mt-1">{String(p.payload["from"] ?? "Source")} → {String(p.payload["to"] ?? "Destination")} · ₹{Number(p.payload["amount"] ?? 0).toLocaleString("en-IN")}</p><p className="mt-1 text-xs text-muted-foreground">Review the simulation, assumptions and available budget before approving. Approval applies the proposed allocation.</p></div>}
      {p.kind === "create_task" && <div className="mt-3 rounded-lg bg-secondary/50 p-3 text-sm"><div className="flex items-center gap-2 font-medium"><ClipboardList className="h-4 w-4 text-primary" /> Task creation request</div><p className="mt-1">{String(p.payload["title"] ?? p.title)} · {String(p.payload["priority"] ?? "medium")} priority · {String(p.payload["due_date"] ?? "No due date")}</p><p className="mt-1 text-xs text-muted-foreground">Review the task owner, deadline and definition of done before approving.</p></div>}
      <details className="mt-3"><summary className="cursor-pointer text-xs font-medium text-muted-foreground">View technical details and simulation payload</summary><pre className="mt-2 overflow-x-auto rounded-lg bg-secondary/50 p-3 text-xs">{JSON.stringify(p.payload, null, 2)}</pre></details>
    </div>
  );
  const list = proposals.data ?? [];
  return (
    <Panel title={<span className="flex items-center gap-2">AI-suggested actions <Info className="h-4 w-4 text-muted-foreground" /></span>} action={<ProvTag kind="Assumed" />}>
      <div className="mb-4 rounded-lg bg-secondary/40 p-3 text-sm text-muted-foreground">AI proposals turn recommendations into reviewable decisions. Admins and Managers review the evidence, assumptions and impact before approving or rejecting. Members can view proposals but cannot authorize budget changes or create tasks through approval.</div>
      {list.length === 0 ? <p className="text-sm text-muted-foreground">No proposals yet. Ask the AI Assistant for a recommendation.</p> : <div className="space-y-3">{list.map(render)}</div>}
    </Panel>
  );
}

function ActivityLog() {
  const a = useQuery(activityQuery());
  return (
    <Panel title="Activity log">
      <ul className="divide-y text-sm">{(a.data ?? []).map((x) => <li key={x.id} className="flex justify-between gap-4 py-2"><span>{x.summary}</span><span className="shrink-0 text-xs text-muted-foreground">{x.actor_email ?? "system"} · {new Date(x.at).toLocaleString()}</span></li>)}</ul>
      {(a.data ?? []).length === 0 && <p className="text-sm text-muted-foreground">Nothing logged yet.</p>}
    </Panel>
  );
}
