// The agent's tools. The system prompt tells the model when to use each one;
// the rules that protect customers (identity, the return window) are checked here in code.

import { gateway } from "./gateway";

export interface SessionState {
  pending: { orderNumber: string; email: string } | null; // a code was "sent" for this order
  verifiedEmail: string | null;                          // set only by verify_code
  failedCodes: number;
  ticketId: string | null;
}
export const newSessionState = (): SessionState => ({ pending: null, verifiedEmail: null, failedCodes: 0, ticketId: null });

const DEMO_CODE = "1111"; // demo only: no email is sent, every one-time code is 1111
const RETURN_WINDOW_DAYS = 30;
const MAX_CODE_ATTEMPTS = 3;

const str = (description: string) => ({ type: "string", description });

export const TOOLS = [
  {
    name: "lookup_order",
    description: "Get the status of an order. Needs the order number and the customer's last name.",
    parameters: { type: "object", properties: { order_number: str("e.g. BK-1001"), last_name: str("customer's last name") }, required: ["order_number", "last_name"] },
  },
  {
    name: "send_code",
    description: "Start identity verification for a return or refund: sends a one-time code to the email on the order. Needs the order number and the email address on the order.",
    parameters: { type: "object", properties: { order_number: str("e.g. BK-1003"), email: str("email address on the order") }, required: ["order_number", "email"] },
  },
  {
    name: "verify_code",
    description: "Check the one-time code the customer typed. On success, returns the order details and whether it can be returned.",
    parameters: { type: "object", properties: { code: str("the code the customer typed") }, required: ["code"] },
  },
  {
    name: "create_return",
    description: "Create a return and refund for a verified order. Only call this after the customer has said yes to your summary of the return.",
    parameters: { type: "object", properties: { order_number: str("the verified order"), reason: str("why, if the customer said; optional") }, required: ["order_number"] },
  },
  {
    name: "search_docs",
    description: "Search Bookly's help center for policies and how-to answers (shipping, returns policy, password reset, gift cards, cancellations).",
    parameters: { type: "object", properties: { query: str("the customer's question") }, required: ["query"] },
  },
  {
    name: "escalate_to_human",
    description: "Hand the conversation to a human agent. Use when the customer is upset, asks for a person, or you can't solve the problem.",
    parameters: { type: "object", properties: { reason: str("short reason"), summary: str("what the customer needs, in one or two sentences") }, required: ["reason", "summary"] },
  },
] as const;

type Args = Record<string, unknown>;
type Result = { content: string; isError: boolean };

interface OrderRow {
  order_number: string; last_name: string; email: string; status: string; carrier: string | null;
  eta: string | null; delivered_at: string | null; note: string | null; items: string; total: number;
}

const ok = (v: unknown): Result => ({ content: JSON.stringify(v), isError: false });
const fail = (msg: string): Result => ({ content: msg, isError: true });
const id = (prefix: string) => `${prefix}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
const normalizeOrder = (s: string) => { const t = s.trim().toUpperCase(); return /^\d+$/.test(t) ? `BK-${t}` : t; };

async function getOrder(env: Env, orderNumber: string) {
  return env.DB.prepare("SELECT * FROM orders WHERE order_number = ?").bind(normalizeOrder(orderNumber)).first<OrderRow>();
}

// The return rule, in one place.
async function returnEligibility(env: Env, o: OrderRow): Promise<{ eligible: boolean; why: string }> {
  const items = JSON.parse(o.items) as { format: string }[];
  if (o.status !== "delivered" || !o.delivered_at) return { eligible: false, why: "The order hasn't been delivered yet." };
  if (items.every((i) => i.format === "ebook")) return { eligible: false, why: "eBooks can't be returned once downloaded." };
  const days = Math.floor((Date.now() - Date.parse(o.delivered_at)) / 86_400_000);
  if (days > RETURN_WINDOW_DAYS) return { eligible: false, why: `It was delivered ${days} days ago; the return window is ${RETURN_WINDOW_DAYS} days.` };
  const existing = await env.DB.prepare("SELECT id FROM returns WHERE order_number = ?").bind(o.order_number).first();
  if (existing) return { eligible: false, why: "A return already exists for this order." };
  return { eligible: true, why: `Delivered ${days} days ago, within the ${RETURN_WINDOW_DAYS}-day window.` };
}

const orderView = (o: OrderRow) => ({
  order_number: o.order_number, status: o.status, carrier: o.carrier, estimated_delivery: o.eta,
  delivered_on: o.delivered_at, note: o.note, items: JSON.parse(o.items), total: o.total,
});

export async function runTool(name: string, args: Args, env: Env, state: SessionState, conversation: string): Promise<Result> {
  const def = TOOLS.find((t) => t.name === name);
  if (!def) return fail(`Unknown tool "${name}".`);
  for (const key of def.parameters.required) {
    if (typeof args[key] !== "string" || !(args[key] as string).trim()) return fail(`Missing "${key}". Ask the customer for it.`);
  }
  const a = args as Record<string, string>;

  switch (name) {
    case "lookup_order": {
      const o = await getOrder(env, a.order_number);
      // Same answer whether the order doesn't exist or the name is wrong.
      if (!o || o.last_name.toLowerCase() !== a.last_name.trim().toLowerCase())
        return fail("No order matches that order number and last name. Ask the customer to check both.");
      return ok(orderView(o));
    }

    case "send_code": {
      const o = await getOrder(env, a.order_number);
      if (!o || o.email.toLowerCase() !== a.email.trim().toLowerCase())
        return fail("No order matches that order number and email. Ask the customer to check both.");
      state.pending = { orderNumber: o.order_number, email: o.email };
      state.failedCodes = 0;
      return ok({ sent: true, message: "A one-time code was emailed to the address on the order. Ask the customer to type it in." });
    }

    case "verify_code": {
      if (!state.pending) return fail("No code has been sent yet. Ask for the order number and email, then send a code.");
      if (state.failedCodes >= MAX_CODE_ATTEMPTS) return fail("Too many wrong codes. Verification is locked; offer to connect the customer with a person.");
      if (a.code.trim() !== DEMO_CODE) {
        state.failedCodes++;
        return fail(`That code is wrong. ${MAX_CODE_ATTEMPTS - state.failedCodes} attempt(s) left.`);
      }
      state.verifiedEmail = state.pending.email;
      const o = (await getOrder(env, state.pending.orderNumber))!;
      const check = await returnEligibility(env, o);
      return ok({
        verified: true, order: orderView(o), return: check,
        next_step: check.eligible
          ? "Summarize the return and ask the customer to confirm. When they say yes, call create_return: the return does not exist until you do."
          : "Explain why it can't be returned. Offer a person if they're unhappy.",
      });
    }

    case "create_return": {
      if (!state.verifiedEmail) return fail("The customer isn't verified. Send a one-time code first.");
      const o = await getOrder(env, a.order_number);
      if (!o || o.email !== state.verifiedEmail) return fail("This order doesn't belong to the verified customer.");
      const check = await returnEligibility(env, o);
      if (!check.eligible) return fail(`Not eligible for a return: ${check.why}`);
      const rma = id("RMA");
      await env.DB.prepare("INSERT INTO returns (id, order_number, reason, refund) VALUES (?,?,?,?)").bind(rma, o.order_number, a.reason?.trim() || "not given", o.total).run();
      return ok({ return_id: rma, refund: o.total, refund_to: "original payment method, 5-7 business days after we receive the book", label: "prepaid return label emailed" });
    }

    case "search_docs": {
      const { data } = (await env.AI.run(env.EMBED_MODEL as any, { text: [a.query] }, gateway(env, { conversation, step: "search_docs" }))) as unknown as { data: number[][] };
      const { matches } = await env.DOCS.query(data[0], { topK: 2, returnMetadata: "all" });
      const hits = matches.filter((m) => m.score >= 0.7).map((m) => ({ title: m.metadata?.title, text: m.metadata?.text, score: +m.score.toFixed(2) }));
      if (!hits.length) return ok({ results: [], best_score: +(matches[0]?.score ?? 0).toFixed(2), instruction: "No help-center article covers this. Tell the customer you don't know and offer to connect them with a person." });
      return ok({ results: hits });
    }

    case "escalate_to_human": {
      if (state.ticketId) return ok({ ticket_id: state.ticketId, message: "Already escalated." });
      const ticket = id("TCK");
      await env.DB.prepare("INSERT INTO tickets (id, reason, summary, email) VALUES (?,?,?,?)").bind(ticket, a.reason, a.summary, state.verifiedEmail).run();
      state.ticketId = ticket;
      return ok({ ticket_id: ticket, message: "A support specialist will reply by email within one business day." });
    }
  }
  return fail(`Unknown tool "${name}".`);
}
