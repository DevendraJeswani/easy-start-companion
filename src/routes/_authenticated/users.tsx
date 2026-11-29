import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { profilesQuery, setRole, setReportingManager, userRolesQuery, adminAccessRequestsQuery, reviewAdminAccessRequest } from "@/lib/api";
import { adminCreateUser } from "@/lib/users.functions";
import { meQuery, type AppRole } from "@/lib/roles";
import { useAdminPreview } from "@/components/zenith/admin-preview";
import { PageHeader, Panel } from "@/components/zenith/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/users")({
  head: () => ({
    meta: [
      { title: "Users · ZENITH Growth Center" },
      { name: "description", content: "Users for the ZENITH growth campaign." },
      { property: "og:title", content: "Users · ZENITH Growth Center" },
      { property: "og:description", content: "Users for the ZENITH growth campaign." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: UsersPage,
});

const ROLE_HELP: Record<AppRole, string> = {
  admin: "Everything: users, data import/reset, targets, budget, thresholds.",
  manager: "Manage tasks and recent weekly reporting; approve reports submitted by assigned members and AI-suggested actions. Cannot edit historical source data.",
  member: "View dashboards, update assigned task status and submit weekly reports for reporting-manager approval.",
};

function UsersPage() {
  const qc = useQueryClient();
  const { isPreview, requestAdminAction } = useAdminPreview();
  const { data: me } = useQuery(meQuery());
  const profiles = useQuery(profilesQuery());
  const roles = useQuery(userRolesQuery());
  const accessRequests = useQuery({ ...adminAccessRequestsQuery(), enabled: me?.role === "admin" });
  const create = useServerFn(adminCreateUser);
  const [f, setF] = useState<{ email: string; password: string; role: AppRole }>({ email: "", password: "", role: "member" });
  const change = useMutation({ mutationFn: ({ id, role }: { id: string; role: AppRole }) => setRole(id, role), onSuccess: () => { toast.success("Role updated"); qc.invalidateQueries({ queryKey: ["user_roles"] }); qc.invalidateQueries({ queryKey: ["profiles"] }); }, onError: (e: Error) => toast.error(e.message) });
  const assignManager = useMutation({ mutationFn: ({ id, manager }: { id: string; manager: string | null }) => setReportingManager(id, manager), onSuccess: () => { toast.success("Reporting manager assigned"); qc.invalidateQueries({ queryKey: ["profiles"] }); }, onError: (e: Error) => toast.error(e.message) });
  const add = useMutation({ mutationFn: () => create({ data: f }), onSuccess: () => { toast.success("User created"); setF({ email: "", password: "", role: "member" }); qc.invalidateQueries({ queryKey: ["profiles"] }); qc.invalidateQueries({ queryKey: ["user_roles"] }); }, onError: (e: Error) => toast.error(e.message) });
  const reviewRequest = useMutation({ mutationFn: ({ id, status }: { id: string; status: "approved" | "rejected" }) => reviewAdminAccessRequest(id, status, me!.id), onSuccess: () => { toast.success("Access request updated"); qc.invalidateQueries({ queryKey: ["admin_access_requests"] }); }, onError: (e: Error) => toast.error(e.message) });

  if (!me) return <div className="p-8 text-sm text-muted-foreground">Loading users…</div>;
  if (me.role !== "admin" && !isPreview) return <div className="mx-auto max-w-xl py-24 text-center"><h1 className="text-2xl font-bold">Admins only</h1><p className="mt-2 text-muted-foreground">Open Admin Preview to explore this panel.</p></div>;

  const previewProfiles = [
    { id: "preview-admin", email: "admin@zenith.demo", full_name: "Demo Admin", reporting_manager_id: null },
    { id: "preview-manager", email: "manager@zenith.demo", full_name: "Demo Manager", reporting_manager_id: null },
    { id: "preview-member", email: "member@zenith.demo", full_name: "Demo Member", reporting_manager_id: "preview-manager" },
  ];
  const visibleProfiles = isPreview ? previewProfiles : profiles.data ?? [];
  const roleOf = (id: string): AppRole => {
    if (id === "preview-admin") return "admin";
    if (id === "preview-manager") return "manager";
    const r = (roles.data ?? []).filter((x) => x.user_id === id).map((x) => x.role);
    return r.includes("admin") ? "admin" : r.includes("manager") ? "manager" : "member";
  };
  const managers = visibleProfiles.filter((p) => roleOf(p.id) === "manager" || roleOf(p.id) === "admin").sort((a,b) => (a.email ?? "").localeCompare(b.email ?? ""));
  const managerLabel = (id: string) => { const manager = managers.find((m) => m.id === id); if (!manager) return "Unassigned"; return isPreview ? manager.full_name ?? "Demo Manager" : `Demo Manager ${managers.indexOf(manager) + 1}`; };
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader title="Users" subtitle={isPreview ? "Admin preview · Explore team roles and controls. Changes require approval from the real Admin." : "Roles are enforced by database policies. Assign a reporting manager to each member before they submit weekly reports."} />
      <Panel title="Admin access requests">
        <p className="mb-4 text-sm text-muted-foreground">{isPreview ? "Illustrative request only. Explore the review controls; no real request will be approved or rejected in preview mode." : "Requests submitted from the public sign-in screen. Approving a request records your decision only; it does not grant Admin permissions. After verifying the requester, use Add a user below to create their account with the same email and the Admin role."}</p>
        {isPreview ? <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3"><div><p className="font-medium">reviewer@example.com</p><p className="text-xs text-muted-foreground">Illustrative preview request · Pending</p></div><div className="flex gap-2"><Button size="sm" onClick={requestAdminAction}>Approve request</Button><Button size="sm" variant="outline" onClick={requestAdminAction}>Reject</Button></div></div>
          : (accessRequests.data ?? []).length === 0 ? <p className="text-sm text-muted-foreground">No Admin access requests yet.</p> : <div className="space-y-3">
          {(accessRequests.data ?? []).map((request) => <div key={request.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3">
            <div className="min-w-0"><p className="break-all font-medium">{request.email}</p><p className="text-xs text-muted-foreground">Requested {new Date(request.requested_at).toLocaleString()} · <span className="capitalize">{request.status}</span></p></div>
            <div className="flex flex-wrap gap-2">
              {request.status === "pending" ? <>
                <Button size="sm" onClick={() => { if (isPreview) requestAdminAction(); else reviewRequest.mutate({ id: request.id, status: "approved" }); }} disabled={reviewRequest.isPending}>Approve request</Button>
                <Button size="sm" variant="outline" onClick={() => { if (isPreview) requestAdminAction(); else reviewRequest.mutate({ id: request.id, status: "rejected" }); }} disabled={reviewRequest.isPending}>Reject</Button>
              </> : request.status === "approved" ? <Button size="sm" variant="outline" onClick={() => setF({ email: request.email, password: "", role: "admin" })}>Use email in Add a user</Button> : null}
            </div>
          </div>)}
        </div>}
      </Panel>
      <Panel title="Team" action={isPreview ? <span className="text-xs text-muted-foreground">Illustrative preview data</span> : undefined}>
        <table className="w-full text-sm">
          <thead><tr className="text-left text-muted-foreground"><th className="py-2">Email</th><th>Role</th><th>Reporting manager</th></tr></thead>
          <tbody>{visibleProfiles.map((p) => (
            <tr key={p.id} className="border-t"><td className="py-2.5">{p.email}{p.id === me?.id && <span className="ml-2 text-xs text-muted-foreground">(you)</span>}</td>
              <td><Select value={roleOf(p.id)} onValueChange={(v) => { if (isPreview) requestAdminAction(); else change.mutate({ id: p.id, role: v as AppRole }); }} disabled={p.id === me?.id}><SelectTrigger className="h-8 w-36"><SelectValue /></SelectTrigger><SelectContent>{(["admin", "manager", "member"] as AppRole[]).map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent></Select></td>
              <td>{roleOf(p.id) === "member" ? <Select value={p.reporting_manager_id ?? "unassigned"} onValueChange={(v) => { if (isPreview) requestAdminAction(); else assignManager.mutate({ id: p.id, manager: v === "unassigned" ? null : v }); }}><SelectTrigger className="h-8 w-48"><SelectValue placeholder="Assign manager" /></SelectTrigger><SelectContent><SelectItem value="unassigned">Unassigned</SelectItem>{managers.slice(0,5).map((m) => <SelectItem key={m.id} value={m.id}>{managerLabel(m.id)}</SelectItem>)}</SelectContent></Select> : <span className="text-xs text-muted-foreground">—</span>}</td></tr>
          ))}</tbody>
        </table>
        <ul className="mt-4 space-y-1 text-xs text-muted-foreground">{(Object.keys(ROLE_HELP) as AppRole[]).map((r) => <li key={r}><b className="text-foreground">{r}</b>: {ROLE_HELP[r]}</li>)}</ul>
      </Panel>
      <p className="text-xs text-muted-foreground">Reporting-manager options are shown as Demo Manager 1–5 and map to actual manager/admin accounts in this workspace. Assignments are required before a member can submit a report.</p>
      <Panel title="Add a user">
        <p className="mb-3 text-sm text-muted-foreground">For an approved Admin request, verify the person first, select the exact requested email and set the role to Admin. Share initial credentials with them securely.</p>
        <div className="flex flex-wrap items-center gap-2">
          <Input className="w-64" placeholder="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          <Input className="w-48" type="password" placeholder="password (8+ chars)" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
          <Select value={f.role} onValueChange={(v) => setF({ ...f, role: v as AppRole })}><SelectTrigger className="w-36"><SelectValue /></SelectTrigger><SelectContent>{(["admin", "manager", "member"] as AppRole[]).map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent></Select>
          <Button disabled={!f.email || f.password.length < 8 || add.isPending} onClick={() => { if (isPreview) requestAdminAction(); else add.mutate(); }}>Create</Button>
        </div>
      </Panel>
    </div>
  );
}
