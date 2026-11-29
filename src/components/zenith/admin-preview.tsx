import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { requestAdminAccess } from "@/lib/admin-access.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type PreviewContextValue = { isPreview: boolean; requestAdminAction: () => void };
const PreviewContext = createContext<PreviewContextValue>({ isPreview: false, requestAdminAction: () => undefined });
export const ADMIN_PREVIEW_KEY = "zenith.admin.preview";

export function AdminPreviewProvider({ children }: { children: ReactNode }) {
  const [isPreview, setIsPreview] = useState(false);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const sendRequest = useServerFn(requestAdminAccess);

  useEffect(() => {
    setIsPreview(sessionStorage.getItem(ADMIN_PREVIEW_KEY) === "true");
    const refresh = () => setIsPreview(sessionStorage.getItem(ADMIN_PREVIEW_KEY) === "true");
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, []);

  const requestAdminAction = useCallback(() => {
    if (isPreview) setOpen(true);
  }, [isPreview]);
  const value = useMemo(() => ({ isPreview, requestAdminAction }), [isPreview, requestAdminAction]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await sendRequest({ data: { email: email.trim() } });
      setSent(true);
      toast.success("Access request sent to the real Admin.");
    } catch {
      toast.error("Could not submit your request. Please try again.");
    }
  }

  return (
    <PreviewContext.Provider value={value}>
      {children}
      {isPreview && open && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/45 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
        <div role="dialog" aria-modal="true" aria-labelledby="admin-preview-title" className="w-full max-w-md rounded-2xl border bg-card p-6 shadow-2xl">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary"><ShieldCheck className="h-5 w-5"/></span><div><h2 id="admin-preview-title" className="font-semibold">Admin access required</h2><p className="text-xs text-muted-foreground">You're exploring the Admin preview.</p></div></div>
            <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary"><X className="h-4 w-4"/></button>
          </div>
          {sent ? <div className="space-y-2 text-sm"><p className="font-medium">Request submitted.</p><p className="text-muted-foreground">You aren't the real Admin, so this action hasn't been performed. The real Admin will review your email and grant access separately if appropriate.</p><Button className="mt-2 w-full" onClick={() => setOpen(false)}>Got it</Button></div> :
            <form onSubmit={submit} className="space-y-3">
              <p className="text-sm leading-6 text-muted-foreground">You can explore this Admin screen, but only the real Admin can execute changes. Enter your email and the real Admin will review your request.</p>
              <label className="grid gap-1.5 text-sm font-medium">Your email<Input type="email" required maxLength={254} placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)}/></label>
              <Button type="submit" className="w-full">Request real Admin access</Button>
            </form>}
        </div>
      </div>}
    </PreviewContext.Provider>
  );
}

export function useAdminPreview() { return useContext(PreviewContext); }
