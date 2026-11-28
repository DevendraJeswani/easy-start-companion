import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Admin-only: create a login with a role. Uses the service key on the server; the caller must be an admin. */
export const adminCreateUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ email: z.string().email(), password: z.string().min(8), role: z.enum(["admin", "manager", "member"]) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: isAdmin, error } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (error || !isAdmin) throw new Error("Only admins can create users");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const created = await supabaseAdmin.auth.admin.createUser({ email: data.email, password: data.password, email_confirm: true });
    if (created.error || !created.data.user) throw new Error(created.error?.message ?? "Could not create user");
    await supabaseAdmin.from("user_roles").delete().eq("user_id", created.data.user.id);
    const { error: re } = await supabaseAdmin.from("user_roles").insert({ user_id: created.data.user.id, role: data.role });
    if (re) throw new Error(re.message);
    return { id: created.data.user.id, email: data.email, role: data.role };
  });
