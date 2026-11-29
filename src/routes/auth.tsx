import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Eye, Loader2, ShieldCheck, MailCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import { prepareDemoAccount } from "@/lib/demo.functions";
import { requestAdminAccess } from "@/lib/admin-access.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in · ZENITH Growth Center" },
      { name: "description", content: "Sign in to the ZENITH Growth Center." },
      { property: "og:title", content: "Sign in · ZENITH Growth Center" },
      { property: "og:description", content: "Sign in to the ZENITH Growth Center." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

const DEMOS = [
  { role: "member" as const, label: "Continue as Demo Member", email: "member@zenith.demo", icon: Eye, blurb: "Explore the demo with limited, read-only access" },
];

function AuthPage() {
  const navigate = useNavigate();
  const prepare = useServerFn(prepareDemoAccount);
  const sendAdminRequest = useServerFn(requestAdminAccess);
  const [busy, setBusy] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [adminRequestOpen, setAdminRequestOpen] = useState(false);
  const [adminEmail, setAdminEmail] = useState("");
  const [requestSent, setRequestSent] = useState(false);

  async function signIn(e: string, p: string) {
    const { error } = await supabase.auth.signInWithPassword({ email: e, password: p });
    if (error) throw error;
    navigate({ to: "/overview", replace: true });
  }

  async function demo(role: "member", e: string) {
    setBusy(role);
    try {
      await prepare({ data: { role } });
      await signIn(e, "Demo@1234");
    } catch {
      toast.error("Could not sign in to the demo account. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-navy p-12 text-navy-foreground lg:flex">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-primary text-lg font-black text-primary-foreground">Z</div>
          <span className="text-lg font-semibold">ZENITH Growth Center</span>
        </div>
        <div>
          <p className="text-5xl font-bold leading-tight tracking-tight">Measure. Diagnose.<br />Decide. Execute.</p>
          <p className="mt-6 max-w-md text-navy-foreground/70">One place for the summit growth team to see what's working, what to change and what to stop.</p>
        </div>
        <p className="text-sm text-navy-foreground/50">ZENITH '27 · Kolkata · 12–14 March 2027</p>
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          <h1 className="text-3xl font-bold tracking-tight">Welcome back</h1>
          <p className="mt-2 text-sm text-muted-foreground">Sign in with your account or explore the demo with a restricted Member account. Admin access requires approval from the real Admin.</p>
          <div className="mt-8 grid gap-3">
            <button type="button" onClick={() => { setAdminRequestOpen((v) => !v); setRequestSent(false); }} className="flex items-center gap-4 rounded-2xl border border-primary/40 bg-primary/5 p-4 text-left shadow-soft transition hover:border-primary">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-primary/10 text-primary"><ShieldCheck className="h-5 w-5" /></span>
              <span><span className="block font-semibold text-foreground">Continue as Admin</span><span className="block text-xs text-muted-foreground">Restricted access · Requires real Admin approval</span></span>
            </button>
            {adminRequestOpen && <div className="rounded-2xl border p-4">
              {requestSent ? <div className="flex gap-3 text-sm"><MailCheck className="h-5 w-5 shrink-0 text-primary" /><div><p className="font-semibold">Request submitted</p><p className="mt-1 text-muted-foreground">The real Admin will review your email address. You cannot open the Admin environment until your access is approved and an account is created for you.</p></div></div> :
                <form className="grid gap-3" onSubmit={async (ev) => { ev.preventDefault(); setBusy("admin-request"); try { await sendAdminRequest({ data: { email: adminEmail.trim() } }); setRequestSent(true); toast.success("Admin access request sent for review."); } catch { toast.error("Could not submit the request. Please try again."); } finally { setBusy(null); } }}>
                  <div><p className="font-semibold">Admin access requires approval</p><p className="mt-1 text-xs text-muted-foreground">You aren't the authorized Admin yet. Enter your email and the real Admin will review your request. Submitting this form does not grant access.</p></div>
                  <Label htmlFor="admin-request-email">Your email</Label><Input id="admin-request-email" type="email" required maxLength={254} placeholder="you@company.com" value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} />
                  <Button type="submit" disabled={busy !== null}>{busy === "admin-request" ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Sending request…</> : "Request Admin access"}</Button>
                </form>}
            </div>}
            {DEMOS.map((d) => (
              <button
                key={d.role}
                type="button"
                disabled={busy !== null}
                onClick={() => demo(d.role, d.email)}
                className="flex items-center gap-4 rounded-2xl border bg-card p-4 text-left shadow-soft transition hover:border-primary disabled:opacity-60"
              >
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-secondary text-primary">
                  {busy === d.role ? <Loader2 className="h-5 w-5 animate-spin" /> : <d.icon className="h-5 w-5" />}
                </span>
                <span>
                  <span className="block font-semibold text-foreground">{d.label}</span>
                  <span className="block text-xs text-muted-foreground">{d.blurb}</span>
                </span>
              </button>
            ))}
          </div>
          <div className="my-8 flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" /></div>
          <form className="grid gap-4" onSubmit={async (ev) => {
            ev.preventDefault(); setBusy("form");
            try { await signIn(email, password); }
            catch { toast.error("Could not sign in. Check your account credentials."); }
            finally { setBusy(null); }
          }}>
            <div className="grid gap-2"><Label htmlFor="email">Email</Label><Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            <div className="grid gap-2"><Label htmlFor="password">Password</Label><Input id="password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} /></div>
            <Button type="submit" disabled={busy !== null}>{busy === "form" ? "Signing in…" : "Sign in"}</Button>
          </form>
        </div>
      </div>
    </div>
  );
}
