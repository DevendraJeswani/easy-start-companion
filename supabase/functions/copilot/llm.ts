// Provider-neutral LLM client. Swap providers with the LLM_PROVIDER secret: "gemini" | "claude" | "mock".
// Only fetch and standard APIs are used so this runs in Deno (Supabase Edge) and in Node (offline evals).
import { mockGenerate } from "./mock.ts";

export type ToolSpec = { name: string; description: string; parameters: { type: "object"; properties: Record<string, unknown>; required?: string[] } };
export type ToolCall = { id: string; name: string; args: Record<string, unknown>; sig?: string };
export type ToolResult = { id: string; name: string; result: unknown };
export type Msg = { role: "user" | "assistant" | "tool"; text?: string; toolCalls?: ToolCall[]; toolResults?: ToolResult[] };
export type GenerateInput = { system: string; messages: Msg[]; tools: ToolSpec[]; json?: boolean };
export type GenerateOutput = { text?: string; toolCalls?: ToolCall[] };
export type LLM = { name: string; generate: (i: GenerateInput) => Promise<GenerateOutput> };

export type LlmConfig = { provider: string; apiKey?: string; model?: string };

async function postJson(url: string, headers: Record<string, string>, body: unknown): Promise<any> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  const txt = await res.text();
  if (!res.ok) throw new Error(`LLM HTTP ${res.status}: ${txt.slice(0, 300)}`);
  return JSON.parse(txt);
}

// ---------------- Gemini (Google AI Studio) ----------------
// On overload (503/429) or a retired model (404) we retry, then fall back to the next model.
const FALLBACK_MODELS = ["gemini-3.1-flash-lite", "gemini-3.5-flash", "gemini-3.8-flash"];
function geminiClient(apiKey: string, model: string): LLM {
  return {
    name: `gemini:${model}`,
    async generate({ system, messages, tools, json }) {
      const contents = messages.map((m) => {
        if (m.role === "user") return { role: "user", parts: [{ text: m.text ?? "" }] };
        if (m.role === "assistant") {
          const parts: unknown[] = [];
          if (m.text) parts.push({ text: m.text });
          for (const c of m.toolCalls ?? []) parts.push({ functionCall: { name: c.name, args: c.args }, ...(c.sig ? { thoughtSignature: c.sig } : {}) });
          return { role: "model", parts };
        }
        return { role: "user", parts: (m.toolResults ?? []).map((r) => ({ functionResponse: { name: r.name, response: { result: r.result } } })) };
      });
      const body: Record<string, unknown> = {
        systemInstruction: { parts: [{ text: system }] },
        contents,
        generationConfig: { temperature: 0.1, ...(json && !tools.length ? { responseMimeType: "application/json" } : {}) },
      };
      if (tools.length) body["tools"] = [{ functionDeclarations: tools.map((t) => ({ name: t.name, description: t.description, parameters: t.parameters })) }];
      let data: any, lastErr: unknown;
      for (const m of [model, ...FALLBACK_MODELS.filter((x) => x !== model)]) {
        for (let attempt = 0; attempt < 2 && !data; attempt++) {
          try { data = await postJson(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { "x-goog-api-key": apiKey }, body); }
          catch (e) { lastErr = e; if (!/HTTP (429|500|503|404)/.test(String(e))) throw e; if (/HTTP 404/.test(String(e))) break; await new Promise((r) => setTimeout(r, 1200 * (attempt + 1))); }
        }
        if (data) break;
      }
      if (!data) throw lastErr;
      const parts: any[] = data?.candidates?.[0]?.content?.parts ?? [];
      const toolCalls = parts.filter((p) => p.functionCall).map((p, i) => ({ id: `g${Date.now()}_${i}`, name: p.functionCall.name as string, args: (p.functionCall.args ?? {}) as Record<string, unknown>, ...(p.thoughtSignature ? { sig: p.thoughtSignature as string } : {}) }));
      const text = parts.filter((p) => typeof p.text === "string").map((p) => p.text as string).join("");
      return { text: text || undefined, toolCalls: toolCalls.length ? toolCalls : undefined };
    },
  };
}

// ---------------- Claude (Anthropic Messages API) ----------------
function claudeClient(apiKey: string, model: string): LLM {
  return {
    name: `claude:${model}`,
    async generate({ system, messages, tools }) {
      const msgs = messages.map((m) => {
        if (m.role === "user") return { role: "user", content: m.text ?? "" };
        if (m.role === "assistant") {
          const content: unknown[] = [];
          if (m.text) content.push({ type: "text", text: m.text });
          for (const c of m.toolCalls ?? []) content.push({ type: "tool_use", id: c.id, name: c.name, input: c.args });
          return { role: "assistant", content };
        }
        return { role: "user", content: (m.toolResults ?? []).map((r) => ({ type: "tool_result", tool_use_id: r.id, content: JSON.stringify(r.result) })) };
      });
      const body: Record<string, unknown> = { model, max_tokens: 2048, temperature: 0.1, system, messages: msgs };
      if (tools.length) body["tools"] = tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }));
      const data = await postJson("https://api.anthropic.com/v1/messages", { "x-api-key": apiKey, "anthropic-version": "2023-06-01" }, body);
      const blocks: any[] = data?.content ?? [];
      const toolCalls = blocks.filter((b) => b.type === "tool_use").map((b) => ({ id: b.id as string, name: b.name as string, args: (b.input ?? {}) as Record<string, unknown> }));
      const text = blocks.filter((b) => b.type === "text").map((b) => b.text as string).join("");
      return { text: text || undefined, toolCalls: toolCalls.length ? toolCalls : undefined };
    },
  };
}

// ---------------- Mock (offline, deterministic: exercises tools + contract without any key) ----------------
function mockClient(): LLM {
  return { name: "mock", generate: async (i) => mockGenerate(i) };
}

/** Provider is chosen by config only; nothing else in the codebase knows which vendor is behind it. */
export function createLLM(cfg: LlmConfig): LLM {
  const provider = (cfg.provider || "mock").toLowerCase();
  if (provider === "mock") return mockClient();
  if (!cfg.apiKey) throw new Error("LLM_API_KEY is not set");
  if (provider === "gemini") return geminiClient(cfg.apiKey, cfg.model || "gemini-3.1-flash-lite");
  if (provider === "claude" || provider === "anthropic") return claudeClient(cfg.apiKey, cfg.model || "claude-sonnet-5-5");
  throw new Error(`Unknown LLM_PROVIDER "${cfg.provider}" (use gemini, claude or mock)`);
}
