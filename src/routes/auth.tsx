import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Eye, Loader2, ShieldCheck, BriefcaseBusiness } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import { prepareDemoAccount } from "@/lib/demo.functions";
import { ADMIN_PREVIEW_KEY } from "@/components/zenith/admin-preview";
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
  { role: "manager" as const, label: "Continue as Demo Manager", email: "manager@zenith.demo", icon: BriefcaseBusiness, blurb: "Explore team execution, weekly reports and manager approvals" },
  { role: "member" as const, label: "Continue as Demo Member", email: "member@zenith.demo", icon: Eye, blurb: "Explore the demo with limited access" },
];

function AuthPage() {
  const navigate = useNavigate();
  const prepare = useServerFn(prepareDemoAccount);
  const [busy, setBusy] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  async function signIn(e: string, p: string) {
    const { error } = await supabase.auth.signInWithPassword({ email: e, password: p });
    if (error) throw error;
    navigate({ to: "/overview", replace: true });
  }

  async function demo(role: "manager" | "member", e: string) {
    setBusy(role);
    try {
      await prepare({ data: { role } });
      await signIn(e, "Demo@1234");
    } catch {
      sessionStorage.removeItem(ADMIN_PREVIEW_KEY);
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
          <p className="mt-2 text-sm text-muted-foreground">Choose a role to explore the workspace. Admin Preview lets you inspect every Admin screen; actual changes still require the real Admin.</p>
          <div className="mt-8 grid gap-3">
            <button type="button" disabled={busy !== null} onClick={async () => { sessionStorage.setItem(ADMIN_PREVIEW_KEY, "true"); await demo("member", "member@zenith.demo"); }} className="flex items-center gap-4 rounded-2xl border border-primary/40 bg-primary/5 p-4 text-left shadow-soft transition hover:border-primary disabled:opacity-60">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-primary/10 text-primary"><ShieldCheck className="h-5 w-5" /></span>
              <span><span className="block font-semibold text-foreground">Explore as Admin</span><span className="block text-xs text-muted-foreground">Full Admin panel preview · Actions require real Admin approval</span></span>
            </button>
            {DEMOS.map((d) => (
              <button
                key={d.role}
                type="button"
                disabled={busy !== null}
                onClick={() => { sessionStorage.removeItem(ADMIN_PREVIEW_KEY); void demo(d.role, d.email); }}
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
            ev.preventDefault(); sessionStorage.removeItem(ADMIN_PREVIEW_KEY); setBusy("form");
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
