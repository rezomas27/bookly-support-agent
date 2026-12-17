// Worker entry: serves the chat page and sends each message to its conversation's Durable Object.

export { BooklySession } from "./session";
import { setup } from "./seed";

const MAX_MESSAGE_CHARS = 2000;

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);

    // Resets the demo data and indexes the help center. Run with `npm run setup`.
    if (request.method === "POST" && url.pathname === "/admin/setup") {
      if (!env.ADMIN_TOKEN || request.headers.get("authorization") !== `Bearer ${env.ADMIN_TOKEN}`) return new Response("forbidden", { status: 403 });
      return Response.json(await setup(env));
    }

    if (request.method !== "POST" || !url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);

    const body = (await request.json().catch(() => null)) as { sessionId?: string; message?: string } | null;
    const sessionId = body?.sessionId;
    if (!sessionId || !/^[a-zA-Z0-9-]{8,64}$/.test(sessionId)) return Response.json({ error: "invalid sessionId" }, { status: 400 });

    const session = env.SESSIONS.get(env.SESSIONS.idFromName(sessionId));

    if (url.pathname === "/api/reset") {
      await session.reset();
      return Response.json({ ok: true });
    }

    if (url.pathname === "/api/chat") {
      const message = body?.message?.trim();
      if (!message) return Response.json({ error: "empty message" }, { status: 400 });
      if (message.length > MAX_MESSAGE_CHARS) return Response.json({ error: "message too long" }, { status: 413 });
      try {
        return Response.json(await session.chat(message));
      } catch (err) {
        console.error("chat failed", err);
        // AI Gateway's rate limit answers 429 once the gateway is over its limit.
        if (/429|rate.?limit/i.test(String(err)))
          return Response.json({ error: "We're getting a lot of messages right now. Please try again in a minute." }, { status: 429 });
        return Response.json({ error: "The assistant is temporarily unavailable. Please try again." }, { status: 502 });
      }
    }

    return Response.json({ error: "not found" }, { status: 404 });
  },
} satisfies ExportedHandler<Env>;
