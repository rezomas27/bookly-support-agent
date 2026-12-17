// One Durable Object per conversation: the agent's memory.
//   messages: the chat history the model sees
//   state:    what the code trusts (who is verified, open ticket). Only tools change it.

import { DurableObject } from "cloudflare:workers";
import { runTurn, type ChatMessage, type TraceEvent } from "./agent";
import { newSessionState, type SessionState } from "./tools";

export interface ChatResponse {
  reply: string;
  trace: TraceEvent[];
  state: { verified: string | null; ticket: string | null };
}

export class BooklySession extends DurableObject<Env> {
  private queue: Promise<unknown> = Promise.resolve();

  // One message at a time per conversation.
  chat(text: string): Promise<ChatResponse> {
    const run = this.queue.then(() => this.handle(text));
    this.queue = run.catch(() => {});
    return run;
  }

  async reset(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }

  private async handle(text: string): Promise<ChatResponse> {
    const messages = (await this.ctx.storage.get<ChatMessage[]>("messages")) ?? [];
    const state = (await this.ctx.storage.get<SessionState>("state")) ?? newSessionState();
    messages.push({ role: "user", content: text });

    const result = await runTurn(this.env, messages, state, this.ctx.id.toString().slice(0, 12));

    // Saved only after the turn succeeds, so a failed model call leaves no half-finished turn behind.
    await this.ctx.storage.put({ messages, state });
    return { ...result, state: { verified: state.verifiedEmail, ticket: state.ticketId } };
  }
}
