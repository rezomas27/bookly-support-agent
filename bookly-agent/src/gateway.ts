// Every model and embedding call goes through AI Gateway: logs, cost and latency analytics,
// and a rate limit. Each call is tagged with its conversation so the dashboard can filter one chat.
export const gateway = (env: Env, metadata: Record<string, string> = {}) => ({ gateway: { id: env.AI_GATEWAY, metadata } });
