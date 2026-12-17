// The agent loop, written by hand (no agent framework):
// call the model -> run any tools it asks for -> feed the results back -> repeat
// until the model replies to the customer, or hand off after MAX_STEPS.

import { SYSTEM_PROMPT, todayLine } from "./prompt";
import { TOOLS, runTool, type SessionState } from "./tools";
import { gateway } from "./gateway";

// OpenAI Chat Completions message shape, which Workers AI accepts for tool calling.
export interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}
export type ChatMessage =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

export interface TraceEvent {
  kind: "model" | "tool" | "guard";
  label: string;
  ms?: number;
  detail?: unknown;
  isError?: boolean;
}

export interface TurnResult {
  reply: string;
  trace: TraceEvent[];
}

const MAX_STEPS = 8; // model calls per customer message; beyond this something is looping

const HANDOFF_REPLY =
  "I'm sorry, I wasn't able to sort this out here. I've flagged the conversation for a member of our support team, who will follow up by email.";

const TOOL_SCHEMAS = TOOLS.map((t) => ({
  type: "function" as const,
  function: { name: t.name, description: t.description, parameters: t.parameters },
}));

export async function runTurn(env: Env, history: ChatMessage[], state: SessionState, conversation: string): Promise<TurnResult> {
  const trace: TraceEvent[] = [];

  for (let step = 0; step < MAX_STEPS; step++) {
    const t0 = Date.now();
    const raw = await env.AI.run(env.MODEL as keyof AiModels, {
      messages: [{ role: "system", content: `${SYSTEM_PROMPT}\n\n${todayLine()}` }, ...history],
      tools: TOOL_SCHEMAS,
      max_tokens: 1024,
      temperature: 0.2, // support answers should be consistent, not creative
    } as never, gateway(env, { conversation, step: String(step + 1) }));
    const { text, toolCalls, finish, usage } = normalize(raw);

    trace.push({
      kind: "model",
      label: `${env.MODEL.split("/").pop()} → ${toolCalls.length ? `${toolCalls.length} tool call(s)` : finish}`,
      ms: Date.now() - t0,
      detail: { usage, gatewayLog: env.AI.aiGatewayLogId },
    });

    history.push({ role: "assistant", content: text || null, ...(toolCalls.length ? { tool_calls: toolCalls } : {}) });

    if (toolCalls.length === 0) return { reply: text.trim() || HANDOFF_REPLY, trace };

    if (finish === "length") {
      // A tool call cut off mid-arguments must never run.
      trace.push({ kind: "guard", label: "output truncated; tools not run", isError: true });
      return { reply: HANDOFF_REPLY, trace };
    }

    for (const call of toolCalls) {
      const t1 = Date.now();
      const args = parseArgs(call.function.arguments);
      const { content, isError } =
        args === undefined
          ? { content: "Arguments were not valid JSON. Call the tool again with a JSON object.", isError: true }
          : await runTool(call.function.name, args, env, state, conversation);
      trace.push({
        kind: "tool",
        label: call.function.name,
        ms: Date.now() - t1,
        isError,
        detail: { input: args ?? call.function.arguments, output: safeParse(content) },
      });
      history.push({ role: "tool", tool_call_id: call.id, content: isError ? `ERROR: ${content}` : content });
    }
  }

  trace.push({ kind: "guard", label: `step limit (${MAX_STEPS}) reached; handing off`, isError: true });
  return { reply: HANDOFF_REPLY, trace };
}

// Workers AI models answer in one of two shapes: OpenAI-style `choices[0].message`,
// or the older `{ response, tool_calls: [{ name, arguments }] }`. Normalize both.
function normalize(raw: any): { text: string; toolCalls: ToolCall[]; finish: string; usage: unknown } {
  const msg = raw?.choices?.[0]?.message;
  if (msg) {
    return {
      text: msg.content ?? "",
      toolCalls: (msg.tool_calls ?? []).map((c: any, i: number) => toToolCall(c.id, c.function?.name, c.function?.arguments, i)),
      finish: raw.choices[0].finish_reason ?? "stop",
      usage: raw.usage,
    };
  }
  return {
    text: typeof raw?.response === "string" ? raw.response : "",
    toolCalls: (raw?.tool_calls ?? []).map((c: any, i: number) => toToolCall(c.id, c.name, c.arguments, i)),
    finish: "stop",
    usage: raw?.usage,
  };
}

function toToolCall(id: string | undefined, name: string, args: unknown, i: number): ToolCall {
  return {
    id: id ?? `call_${Date.now().toString(36)}_${i}`,
    type: "function",
    function: { name, arguments: typeof args === "string" ? args : JSON.stringify(args ?? {}) },
  };
}

function parseArgs(s: string): Record<string, unknown> | undefined {
  try {
    const v = JSON.parse(s || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : undefined;
  } catch {
    return undefined;
  }
}

function safeParse(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
}
