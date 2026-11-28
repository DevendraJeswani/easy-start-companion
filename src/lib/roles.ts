import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type AppRole = "admin" | "manager" | "member";

export const meQuery = () =>
  queryOptions({
    queryKey: ["me"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return null;
      const { data } = await supabase.from("user_roles").select("role").eq("user_id", u.user.id);
      const roles = (data ?? []).map((r) => r.role as AppRole);
      const role: AppRole = roles.includes("admin") ? "admin" : roles.includes("manager") ? "manager" : "member";
      return { id: u.user.id, email: u.user.email ?? "", role };
    },
  });

export const canEdit = (role: AppRole | undefined) => role === "admin" || role === "manager";
export const isAdmin = (role: AppRole | undefined) => role === "admin";
