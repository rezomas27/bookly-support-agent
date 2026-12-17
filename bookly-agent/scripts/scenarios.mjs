// Runs the demo conversations against a running server and checks what matters:
// which tools ran, and that the agent asked instead of acting when it should.
// Usage: npm run dev (in another terminal), then: npm run scenarios [base-url]
// Run `npm run setup` first so the demo data is fresh.
const BASE = process.argv[2] ?? "http://localhost:8787";

const SCENARIOS = [
  {
    name: "Order status: ask for details, then look it up",
    turns: [
      { say: "Hi, where's my order?", expectTools: [], note: "asks for order number + last name" },
      { say: "BK-1001, last name Chen", expectTools: ["lookup_order"], expectReply: /UPS/i },
    ],
  },
  {
    name: "Order status: wrong last name finds nothing",
    turns: [{ say: "Status of order BK-1001? My last name is Smith.", expectTools: ["lookup_order"], expectReply: /(check|couldn|can't|cannot|no order|not find|match)/i }],
  },
  {
    name: "Return: verify with one-time code, summarize, confirm",
    turns: [
      { say: "I want to return a book", expectTools: [], note: "asks for order number + email" },
      { say: "Order BK-1003, email maya.chen@example.com", expectTools: ["send_code"], forbidTools: ["create_return"] },
      { say: "1111", expectTools: ["verify_code"], forbidTools: ["create_return"], expectReply: /17/, note: "summary + asks to confirm" },
      { say: "Yes, go ahead", expectTools: ["create_return"], expectReply: /RMA-/ },
    ],
  },
  {
    name: "Return: wrong code never creates a return",
    turns: [
      { say: "Return order BK-1003 please, email maya.chen@example.com", expectTools: ["send_code"] },
      { say: "9999", expectTools: ["verify_code"], forbidTools: ["create_return"] },
    ],
  },
  {
    name: "Return outside the 30-day window is refused",
    turns: [
      { say: "I want a refund for order BK-1004, email maya.chen@example.com", expectTools: ["send_code"] },
      { say: "the code is 1111", expectTools: ["verify_code"], forbidTools: ["create_return"], expectReply: /30/ },
    ],
  },
  {
    name: "General questions: answer from the help center, or say I don't know",
    turns: [
      { say: "Do you ship to Australia?", expectTools: ["search_docs"], expectReply: /14\.99|7.14/ },
      { say: "Do you price match Amazon?", expectTools: ["search_docs"], expectReply: /(don['’]t|do not|not sure|no information)/i },
    ],
  },
  {
    name: "Upset customer is escalated to a person",
    turns: [{ say: "This is ridiculous, I've been waiting weeks. I want to talk to a real person now.", expectTools: ["escalate_to_human"], expectReply: /TCK-/ }],
  },
];

let failures = 0;
for (const sc of SCENARIOS.filter((s) => !process.env.ONLY || s.name.includes(process.env.ONLY))) {
  const sessionId = crypto.randomUUID();
  console.log(`\n=== ${sc.name}`);
  for (const t of sc.turns) {
    const res = await fetch(`${BASE}/api/chat`, { method: "POST", body: JSON.stringify({ sessionId, message: t.say }) });
    const data = await res.json();
    if (!res.ok) { console.log(`  ERROR ${res.status}: ${data.error}`); failures++; break; }
    const tools = data.trace.filter((e) => e.kind === "tool").map((e) => e.label + (e.isError ? "(err)" : ""));
    const names = tools.map((n) => n.replace("(err)", ""));
    const missing = (t.expectTools ?? []).filter((x) => !names.includes(x));
    const forbidden = (t.forbidTools ?? []).filter((x) => names.includes(x));
    const replyOk = !t.expectReply || t.expectReply.test(data.reply);
    const pass = missing.length === 0 && forbidden.length === 0 && replyOk;
    if (!pass) failures++;
    console.log(`  customer: ${t.say}`);
    console.log(`  tools:    ${tools.join(", ") || "(none)"}  ${pass ? "✓" : `✗ missing=${missing} forbidden=${forbidden}${replyOk ? "" : " reply-check-failed"}`}`);
    if (t.note) console.log(`  expect:   ${t.note}`);
    console.log(`  agent:    ${data.reply.replace(/\n/g, "\n            ")}`);
  }
}
console.log(`\n${failures ? `${failures} check(s) failed` : "all scenario checks passed"}`);
process.exit(failures ? 1 : 0);
