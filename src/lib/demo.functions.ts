import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const prepareDemoAccount = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ role: z.enum(["admin", "manager", "member"]) }).parse(d))
  .handler(async ({ data }) => {
    const { ensureDemoAccount } = await import("./demo.server");
    return ensureDemoAccount(data.role);
  });
