import { createFileRoute, Link, Outlet, redirect, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  LayoutDashboard, Filter, Megaphone, ListChecks, Flag, Sparkles, Database, Users, BookOpen,
  PanelLeftClose, PanelLeftOpen, LogOut, Compass, ChevronLeft, ChevronRight,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { meQuery, type AppRole } from "@/lib/roles";
import { DatasetProvider, useDataset } from "@/lib/dataset";
import { PillToggle } from "@/components/zenith/ui";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
  },
  component: Layout,
});

const NAV: { to: string; label: string; icon: typeof Filter; admin?: boolean }[] = [
  { to: "/overview", label: "Overview", icon: LayoutDashboard },
  { to: "/funnel", label: "Funnel", icon: Filter },
  { to: "/campaigns", label: "Campaigns", icon: Megaphone },
  { to: "/tasks", label: "Tasks", icon: ListChecks },
  { to: "/gates", label: "Gates & Decisions", icon: Flag },
  { to: "/assistant", label: "AI Assistant", icon: Sparkles },
  { to: "/data", label: "Data", icon: Database, admin: true },
  { to: "/users", label: "Users", icon: Users, admin: true },
  { to: "/assumptions", label: "Assumptions", icon: BookOpen },
];

const ROLE_STYLE: Record<AppRole, string> = {
  admin: "bg-navy text-navy-foreground",
  manager: "bg-primary text-primary-foreground",
  member: "bg-secondary text-secondary-foreground",
};

function Layout() {
  const [collapsed, setCollapsed] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [tourStep, setTourStep] = useState(0);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const { data: me } = useQuery(meQuery());
  const qc = useQueryClient();
  const navigate = useNavigate();

  useEffect(() => {
    if (!me?.id) return;
    const key = `zenith.tour.completed.${me.id}`;
    if (localStorage.getItem(key) !== "true") setTourOpen(true);
  }, [me?.id]);

  function finishTour() {
    if (me?.id) localStorage.setItem(`zenith.tour.completed.${me.id}`, "true");
    setTourOpen(false);
    setTourStep(0);
  }

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <DatasetProvider>
      <div className="flex min-h-screen w-full bg-background">
        <aside className={cn("sticky top-0 flex h-screen shrink-0 flex-col bg-sidebar text-sidebar-foreground transition-all", collapsed ? "w-16" : "w-60")}>
          <div className="flex h-16 items-center gap-3 px-4">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary font-black text-primary-foreground">Z</div>
            {!collapsed && <span className="truncate font-semibold">ZENITH Growth</span>}
          </div>
          <nav className="mt-4 flex flex-1 flex-col gap-1 px-2">
            {NAV.filter((n) => !n.admin || me?.role === "admin").map((n) => {
              const active = path.startsWith(n.to);
              return (
                <Link
                  key={n.to}
                  to={n.to}
                  title={n.label}
                  className={cn(
                    "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                    active ? "bg-sidebar-primary text-sidebar-primary-foreground" : "text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                  )}
                >
                  <n.icon className="h-4 w-4 shrink-0" />
                  {!collapsed && <span className="truncate">{n.label}</span>}
                  {!collapsed && n.admin && <span className="ml-auto text-[10px] uppercase opacity-60">Admin</span>}
                </Link>
              );
            })}
          </nav>
          <div className="flex flex-col gap-1 p-2">
            <button type="button" onClick={() => setCollapsed((c) => !c)} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-sidebar-foreground/75 hover:bg-sidebar-accent">
              {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
              {!collapsed && "Collapse"}
            </button>
            <button type="button" onClick={signOut} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-sidebar-foreground/75 hover:bg-sidebar-accent">
              <LogOut className="h-4 w-4" />
              {!collapsed && "Sign out"}
            </button>
          </div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-10 flex h-16 items-center justify-between gap-4 border-b bg-background/90 px-8 backdrop-blur">
            <div className="flex items-center gap-3"><DatasetSwitch /><button type="button" onClick={() => { setTourStep(0); setTourOpen(true); }} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium text-muted-foreground transition hover:bg-secondary hover:text-foreground"><Compass className="h-4 w-4" />Take a tour</button></div>
            {me && (
              <div className="flex items-center gap-3">
                <div className="text-right">
                  <div className="text-sm font-medium text-foreground">{me.email}</div>
                </div>
                <span className={cn("rounded-full px-3 py-1 text-xs font-semibold capitalize", ROLE_STYLE[me.role])}>{me.role}</span>
                <div className="grid h-9 w-9 place-items-center rounded-full bg-secondary text-sm font-semibold uppercase text-secondary-foreground">{me.email.slice(0, 1)}</div>
              </div>
            )}
          </header>
          <main className="flex-1 px-8 py-8">
            <Outlet />
          </main>
        </div>
      </div>
      <Dialog open={tourOpen} onOpenChange={(open) => { if (!open) finishTour(); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-primary"><Compass className="h-4 w-4" /> Quick walkthrough <span className="ml-auto text-muted-foreground">{tourStep + 1} of {TOUR_STEPS.length}</span></div>
            <DialogTitle className="text-2xl">{TOUR_STEPS[tourStep]!.title}</DialogTitle>
            <DialogDescription className="text-sm leading-6">{TOUR_STEPS[tourStep]!.description}</DialogDescription>
          </DialogHeader>
          {tourStep === 3 && me && <div className="rounded-lg border p-3 text-sm"><strong>Your permissions ({me.role})</strong><p className="mt-1">{me.role === "admin" ? "Data: edit historical rows, import and reset. Users: assign roles and reporting managers. Gates: edit reports directly." : me.role === "manager" ? "Gates: submit and correct recent reports, approve assigned member submissions. Tasks: manage execution and eligible AI proposals. Historical edits and user management require an admin." : "Gates: submit reports for your assigned manager to approve. Tasks: update your assigned task status. Historical data, official metrics and budgets cannot be edited directly."}</p></div>}
          <div className="flex gap-1.5">{TOUR_STEPS.map((item, i) => <div key={item.title} className={`h-1.5 flex-1 rounded-full ${i <= tourStep ? "bg-primary" : "bg-secondary"}`} />)}</div>
          <DialogFooter className="flex-row items-center justify-between sm:justify-between">
            <button type="button" onClick={finishTour} className="text-sm text-muted-foreground hover:text-foreground">Skip tour</button>
            <div className="flex gap-2">{tourStep > 0 && <button type="button" onClick={() => setTourStep((v) => v - 1)} className="rounded-lg border px-3 py-2 text-sm"><ChevronLeft className="mr-1 inline h-4 w-4" />Back</button>}{tourStep < TOUR_STEPS.length - 1 ? <button type="button" onClick={() => setTourStep((v) => v + 1)} className="rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground">Next<ChevronRight className="ml-1 inline h-4 w-4" /></button> : <button type="button" onClick={finishTour} className="rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground">Get started</button>}</div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DatasetProvider>
  );
}

function DatasetSwitch() {
  const { dataset, setDataset } = useDataset();
  return (
    <PillToggle
      value={dataset}
      onChange={setDataset}
      options={[
        { value: "2025", label: "2025 actuals" },
        { value: "2027", label: "2027 plan" },
      ]}
    />
  );
}


const TOUR_STEPS = [
  { title: "Welcome to ZENITH", description: "Your growth command center. Use the switch at the top to move between 2025 actuals and the 2027 plan." },
  { title: "Overview and Funnel", description: "Start with headline KPIs, targets and budget. The Funnel page shows how people move from reach and identification through registration, confirmation and attendance." },
  { title: "Campaigns", description: "Compare campaigns by spend, registrations, attendance and efficiency. Open a campaign to investigate its performance." },
  { title: "Gates & Decisions", description: "Track progress against registration targets. Submit weekly figures here; member submissions go to the assigned reporting manager for approval." },
  { title: "AI Assistant and Tasks", description: "Ask business questions, explore recommendations, manage tasks and review activity. Your available actions depend on your role." },
];
