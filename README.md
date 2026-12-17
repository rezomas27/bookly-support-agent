# Bookly support agent

An AI customer-support agent for Bookly, a fictional online bookstore. It handles order status, returns and refunds (behind a one-time PIN), questions answered from the help center, and escalation to a person.

## Try it (no setup needed)

The prototype is already deployed. Open it in your browser:

**https://bookly-agent.sammy-mozer-305.workers.dev**

Access is limited to invited reviewers: sign in with the email address you were invited with, and Cloudflare will email you a login code.

Demo data:

| Order | Last name | Email | What it shows |
|---|---|---|---|
| BK-1001 | Chen | maya.chen@example.com | Shipped, in transit |
| BK-1003 | Chen | maya.chen@example.com | Delivered 12 days ago: can be refunded |
| BK-1004 | Chen | maya.chen@example.com | Delivered 47 days ago: outside the 30-day window |
| BK-1006 | Patel | jordan.p@example.com | Delayed: delivery problem |

The one-time PIN is always **1111** (no email is sent in the demo).

Things to try:
- "Where's my order?" (it asks for your order number and last name first)
- "I want a refund": give BK-1003 and Maya's email, enter PIN 1111, then confirm
- "Do you ship to Australia?" (answered from the help center) and "Do you price match?" (it says it doesn't know)
- "This is ridiculous, I want a real person" (escalates with a ticket number)

The panel on the right shows every model call and tool call the agent makes.

**Pitch deck:** https://bookly-deck.sammy-mozer-305.workers.dev (← → to move, N for speaker notes)

## How it works

![Architecture](bookly-deck/public/architecture.png)

- **Agent loop** (`bookly-agent/src/agent.ts`): call the model, run any tools it asks for, send the results back, repeat until it replies (at most 8 steps). No agent framework.
- **System prompt** (`src/prompt.ts`): the job, when to ask clarifying questions, and when to use each tool.
- **Tools** (`src/tools.ts`): look up an order, send and verify the one-time PIN, create a return, search the help center, escalate. Identity and the return policy are checked here in code, so the model can't skip them.
- **Memory** (`src/session.ts`): one Durable Object per conversation holds the history and whether the customer is verified.
- **Data:** D1 (SQLite) for orders, returns and tickets; Vectorize for the help-center articles; AI Gateway in front of the model for logs and rate limits.
- **Model:** GLM-4.7-flash on Workers AI: good at tool calling, fast, and cheap.

## Run your own copy (optional)

Only needed if you want to change the code or host it yourself. You need Node.js 20+ and a free Cloudflare account.

```bash
git clone https://github.com/rezomas27/bookly-support-agent.git
cd bookly-support-agent/bookly-agent
npm install
npx wrangler login                     # sign in to your Cloudflare account

# Create the database and the vector index on your account
npx wrangler d1 create bookly-db       # copy the database_id it prints into wrangler.jsonc
npx wrangler vectorize create bookly-docs --dimensions=768 --metric=cosine

cp .dev.vars.example .dev.vars         # set ADMIN_TOKEN to any long random string
npm run db:migrate                     # create the tables (local and remote)

npm run dev                            # starts the agent at http://localhost:8787
npm run setup                          # in a second terminal: load demo orders and index the help center
```

Then open http://localhost:8787. To check the agent's behavior, run `npm run scenarios` (7 scripted conversations).

To deploy it to your own `workers.dev` URL:

```bash
npx wrangler secret put ADMIN_TOKEN    # same value as in .dev.vars
npm run deploy
npm run setup -- https://bookly-agent.<your-subdomain>.workers.dev
```

Notes:
- If your Cloudflare login has more than one account, put `CLOUDFLARE_ACCOUNT_ID=...` in `bookly-agent/.env`.
- The model and embedding calls use Workers AI, billed to your account. A conversation costs about a tenth of a cent.
- `npm run setup` also resets the demo data, so refunds can be tried again.

## Repo layout

| Folder | What it is |
|---|---|
| [`bookly-agent/`](bookly-agent/) | The agent (Cloudflare Worker) |
| [`bookly-deck/`](bookly-deck/) | The 4-slide pitch deck (a static page) |
