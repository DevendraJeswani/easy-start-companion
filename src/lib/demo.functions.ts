import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const prepareDemoAccount = createServerFn({ method: "POST" })
  // Public demo entry only allows the fixed Member and Manager demo identities.
  // Admin is never provisioned through this public endpoint.
  .validator((d) => z.object({ role: z.enum(["member", "manager"]) }).parse(d))
  .handler(async ({ data }) => {
    const { ensureDemoAccount } = await import("./demo.server");
    return ensureDemoAccount(data.role);
  });
