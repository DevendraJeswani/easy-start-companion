import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const prepareDemoAccount = createServerFn({ method: "POST" })
  .validator((d) => z.object({ role: z.enum(["admin", "manager", "member"]), slot: z.number().int().min(1).max(5).default(1) }).parse(d))
  .handler(async ({ data }) => {
    const { ensureDemoAccount } = await import("./demo.server");
    return ensureDemoAccount(data.role, data.slot);
  });
