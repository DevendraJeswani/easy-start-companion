// Supabase Edge Function "copilot" (Deno). Runs every database call with the CALLER's JWT, so RLS and role rules apply.
// Secrets (set with `supabase secrets set`, never in code): LLM_API_KEY, LLM_PROVIDER (gemini|claude|mock), LLM_MODEL (optional).
// POST { message: string, conversation_id?: string } -> { conversation_id, reply, citations, assumptions, missing_data, proposed_action?, ... }
import { createClient } from "npm:@supabase/supabase-js@2";
import { createLLM } from "./llm.ts";
import { runCopilot } from "./core.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  try {
    const auth = req.headers.get("Authorization");
    if (!auth) return json({ error: "Missing Authorization header" }, 401);
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const { data: u, error: ue } = await sb.auth.getUser();
    if (ue || !u.user) return json({ error: "Not signed in" }, 401);

    const { data: roles } = await sb.from("user_roles").select("role").eq("user_id", u.user.id);
    const rs = (roles ?? []).map((r: { role: string }) => r.role);
    const role = rs.includes("admin") ? "admin" : rs.includes("manager") ? "manager" : rs.includes("member") ? "member" : null;
    if (!role) return json({ error: "No role assigned" }, 403);

    const body = await req.json().catch(() => ({}));
    const message = String(body.message ?? "").trim().slice(0, 2000);
    if (!message) return json({ error: "message is required" }, 400);

    let conversationId: string | null = body.conversation_id ?? null;
    if (!conversationId) {
      const { data, error } = await sb.from("ai_conversations").insert({ title: message.slice(0, 60) }).select("id").single();
      if (error) throw error;
      conversationId = data.id;
    }
    const { data: past } = await sb.from("ai_messages").select("role,content").eq("conversation_id", conversationId).order("created_at", { ascending: false }).limit(12);
    const history = (past ?? []).reverse().map((m: { role: "user" | "assistant"; content: string }) => ({ role: m.role, text: m.content }));

    const rpc = async (fn: string, args: Record<string, unknown> = {}) => {
      const { data, error } = await sb.rpc(fn, args);
      if (error) throw new Error(`${fn}: ${error.message}`);
      return data;
    };
    const llm = createLLM({ provider: Deno.env.get("LLM_PROVIDER") ?? "gemini", apiKey: Deno.env.get("LLM_API_KEY") ?? undefined, model: Deno.env.get("LLM_MODEL") ?? undefined });
    const out = await runCopilot({ llm, rpc, message, history, role, conversationId });

    await sb.from("ai_messages").insert({ conversation_id: conversationId, role: "user", content: message });
    const { evidence: _evidence, ...payload } = out;
    await sb.from("ai_messages").insert({ conversation_id: conversationId, role: "assistant", content: out.reply, payload });
    return json({ conversation_id: conversationId, role, ...out });
  } catch (e) {
    console.error("copilot error", e);
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
