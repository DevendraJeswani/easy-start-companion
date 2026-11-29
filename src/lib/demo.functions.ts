import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const prepareDemoAccount = createServerFn({ method: "POST" })
  // Public demo entry is intentionally restricted to Member. Never allow a caller
  // to choose Admin or Manager here: the demo database also contains real source data.
  .validator((d) => z.object({ role: z.enum(["member", "manager"]) }).parse(d))
  .handler(async ({ data }) => {
    const { ensureDemoAccount } = await import("./demo.server");
    return ensureDemoAccount(data.role);
  });
