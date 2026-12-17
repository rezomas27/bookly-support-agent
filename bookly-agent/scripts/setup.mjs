// Resets demo orders and indexes the help center into Vectorize.
// Usage: npm run setup [-- https://your-worker.workers.dev]   (defaults to local dev)
import { readFileSync } from "node:fs";

const BASE = process.argv[2] ?? "http://localhost:8787";
const token = readFileSync(new URL("../.dev.vars", import.meta.url), "utf8").match(/ADMIN_TOKEN=(.+)/)?.[1]?.trim();
if (!token) throw new Error("ADMIN_TOKEN missing from .dev.vars");

const res = await fetch(`${BASE}/admin/setup`, { method: "POST", headers: { authorization: `Bearer ${token}` } });
console.log(res.status, await res.text());
