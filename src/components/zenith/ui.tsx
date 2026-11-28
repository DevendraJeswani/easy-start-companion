import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Info } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { fmtPct } from "@/lib/format";

export type Provenance = "Source" | "Assumed" | "Simulated";

export function ProvTag({ kind }: { kind: Provenance }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
        kind === "Source" && "bg-secondary text-secondary-foreground",
        kind === "Assumed" && "border border-dashed border-warning bg-warning-soft text-warning",
        kind === "Simulated" && "border border-dashed border-primary/50 bg-background text-primary",
      )}
    >
      {kind}
    </span>
  );
}

export function Panel({ title, action, children, className }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-2xl border bg-card p-6 shadow-soft", className)}>
      {(title || action) && (
        <div className="mb-5 flex items-center justify-between gap-3">
          {title && <h2 className="text-base font-semibold text-foreground">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function DeltaChip({ value, invert = false, label }: { value: number | null; invert?: boolean; label?: string }) {
  if (value === null) return <span className="text-xs text-muted-foreground">{label ? `no change data ${label}` : "–"}</span>;
  const up = value >= 0;
  const good = invert ? !up : up;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs">
      <span
        className={cn(
          "inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-semibold",
          good ? "bg-success-soft text-success" : "bg-destructive-soft text-destructive",
        )}
      >
        {up ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
        {fmtPct(Math.abs(value))}
      </span>
      {label && <span className="text-muted-foreground">{label}</span>}
    </span>
  );
}

export function InfoTip({ children }: { children: ReactNode }) {
  return (
    <TooltipProvider delayDuration={100}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button type="button" aria-label="How this is calculated" className="text-muted-foreground hover:text-primary">
            <Info className="h-3.5 w-3.5" />
          </button>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs text-xs leading-relaxed">{children}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

export function KpiCard({ label, value, prov, delta, tip }: { label: string; value: string; prov: Provenance; delta?: ReactNode; tip?: ReactNode }) {
  return (
    <div className="rounded-2xl border bg-card p-5 shadow-soft">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
          {label} {tip && <InfoTip>{tip}</InfoTip>}
        </span>
        <ProvTag kind={prov} />
      </div>
      <div className="mt-3 text-3xl font-bold tracking-tight text-foreground">{value}</div>
      <div className="mt-2 min-h-5">{delta}</div>
    </div>
  );
}

export function PillToggle<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-full border bg-card p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-full px-4 py-1.5 text-sm font-medium transition-colors",
            value === o.value ? "bg-navy text-navy-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function ComingNext({ title, points }: { title: string; points: string[] }) {
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={title} subtitle="Built in an upcoming step" />
      <Panel>
        <ul className="grid gap-3 sm:grid-cols-2">
          {points.map((p) => (
            <li key={p} className="rounded-xl bg-secondary/60 p-4 text-sm text-secondary-foreground">{p}</li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
