# Bookly support agent

An AI customer-support agent for Bookly, a fictional online bookstore. It handles order status, returns and refunds, and general questions, and hands off to a person when needed.

**Live demo:** https://bookly-agent.sammy-mozer-305.workers.dev
Demo orders: BK-1001 to BK-1004 (last name Chen, maya.chen@example.com) and BK-1005 to BK-1006 (Patel, jordan.p@example.com). The one-time code is always **1111**.

## How it works

```
Browser chat → Worker → Durable Object (one per conversation: history + who is verified)
                          → agent loop ⇄ Workers AI (glm-4.7-flash) + system prompt
                              ├─ lookup_order        → D1 (orders)
                              ├─ send_code / verify_code   (demo code 1111)
                              ├─ create_return       → D1 (returns), needs verification, checks the 30-day window
                              ├─ search_docs         → Vectorize (help-center articles)
                              └─ escalate_to_human   → D1 (tickets)
```

- **Prompt** (`src/prompt.ts`): the job, when to ask clarifying questions, and when to use each tool.
- **Tools** (`src/tools.ts`): identity and the return policy are checked here, in code, so the model can't skip them.
- **Loop** (`src/agent.ts`): call the model, run the tools it asks for, feed the results back, repeat (at most 8 steps).
- **Memory** (`src/session.ts`): one Durable Object per conversation.

## Run it

```bash
npm install
npx wrangler login
cp .dev.vars.example .dev.vars        # set ADMIN_TOKEN to any random string
npm run db:migrate                    # create the D1 tables
npm run dev                           # http://localhost:8787
npm run setup                         # load demo orders and index the help center
npm run scenarios                     # run the scripted test conversations
```

You also need a D1 database and a Vectorize index (`npx wrangler d1 create bookly-db`, `npx wrangler vectorize create bookly-docs --dimensions=768 --metric=cosine`). Put the D1 id in `wrangler.jsonc`.
If your Cloudflare login has more than one account, set `CLOUDFLARE_ACCOUNT_ID` in `.env`.
