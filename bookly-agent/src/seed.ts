// Demo data. `npm run setup` resets the database and indexes the help center, so
// delivery dates stay relative to today however long after the build you run it.
import { DOCS } from "./docs";
import { gateway } from "./gateway";

const day = 86_400_000;
const daysAgo = (n: number) => new Date(Date.now() - n * day).toISOString().slice(0, 10);
const daysFromNow = (n: number) => new Date(Date.now() + n * day).toISOString().slice(0, 10);
const book = (title: string, price: number, format = "paperback") => ({ title, format, price });

function orders() {
  return [
    { n: "BK-1001", last: "Chen", email: "maya.chen@example.com", status: "shipped", carrier: "UPS", eta: daysFromNow(2), items: [book("The Overstory", 18.95)] },
    { n: "BK-1002", last: "Chen", email: "maya.chen@example.com", status: "processing", items: [book("Project Hail Mary", 16.99, "hardcover")] },
    { n: "BK-1003", last: "Chen", email: "maya.chen@example.com", status: "delivered", delivered: daysAgo(12), items: [book("Piranesi", 17.0)] },
    { n: "BK-1004", last: "Chen", email: "maya.chen@example.com", status: "delivered", delivered: daysAgo(47), items: [book("Educated", 15.0)] },
    { n: "BK-1005", last: "Patel", email: "jordan.p@example.com", status: "delivered", delivered: daysAgo(5), items: [book("Dune Messiah", 9.99, "ebook")] },
    { n: "BK-1006", last: "Patel", email: "jordan.p@example.com", status: "delayed", carrier: "FedEx", note: "Delivery exception: carrier could not find the address", items: [book("Dune", 10.99)] },
  ];
}

export async function setup(env: Env) {
  const insert = env.DB.prepare(
    "INSERT INTO orders (order_number, last_name, email, status, carrier, eta, delivered_at, note, items, total) VALUES (?,?,?,?,?,?,?,?,?,?)",
  );
  await env.DB.batch([
    env.DB.prepare("DELETE FROM returns"),
    env.DB.prepare("DELETE FROM tickets"),
    env.DB.prepare("DELETE FROM orders"),
    ...orders().map((o) =>
      insert.bind(o.n, o.last, o.email, o.status, o.carrier ?? null, o.eta ?? null, o.delivered ?? null, o.note ?? null,
        JSON.stringify(o.items), o.items.reduce((s, i) => s + i.price, 0)),
    ),
  ]);

  const { data } = (await env.AI.run(env.EMBED_MODEL as any, { text: DOCS.map((d) => `${d.title}. ${d.text}`) }, gateway(env, { step: "setup" }))) as unknown as { data: number[][] };
  await env.DOCS.upsert(DOCS.map((d, i) => ({ id: d.id, values: data[i], metadata: { title: d.title, text: d.text } })));
  return { orders: orders().length, docs: DOCS.length };
}
