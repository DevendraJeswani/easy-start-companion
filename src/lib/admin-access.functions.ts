import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/** Public request intake. This only creates a review request; it never assigns a role. */
export const requestAdminAccess = createServerFn({ method: "POST" })
  .validator((d) => z.object({ email: z.string().trim().email().max(254) }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const email = data.email.toLowerCase();
    const { error } = await supabaseAdmin.from("admin_access_requests").insert({ email });
    if (error && !error.message.toLowerCase().includes("duplicate")) {
      throw new Error("Could not submit your request. Please try again later.");
    }
    return { submitted: true };
  });
