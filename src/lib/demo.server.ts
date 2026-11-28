import type { AppRole } from "./roles";

export const DEMO_PASSWORD = "Demo@1234";
export const DEMO_ACCOUNTS: Record<AppRole, string> = {
  admin: "admin@zenith.demo",
  manager: "manager@zenith.demo",
  member: "member@zenith.demo",
};

/** Creates the fixed demo account for a role (idempotent) and gives it exactly that role. */
export async function ensureDemoAccount(role: AppRole) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const email = DEMO_ACCOUNTS[role];
  const { data: list, error: listErr } = await supabaseAdmin.auth.admin.listUsers({ perPage: 200 });
  if (listErr) throw new Error("Could not prepare demo account");
  let user = list.users.find((u) => u.email === email);
  if (!user) {
    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email,
      password: DEMO_PASSWORD,
      email_confirm: true,
    });
    if (error || !data.user) throw new Error("Could not create demo account");
    user = data.user;
  }
  // exactly one role: the new-user trigger adds "member", so replace whatever exists
  const { data: existing } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", user.id);
  const roles = (existing ?? []).map((r) => r.role);
  if (!(roles.length === 1 && roles[0] === role)) {
    await supabaseAdmin.from("user_roles").delete().eq("user_id", user.id);
    await supabaseAdmin.from("user_roles").insert({ user_id: user.id, role });
  }
  return { email };
}
