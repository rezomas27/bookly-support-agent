CREATE TABLE orders (
  order_number TEXT PRIMARY KEY,
  last_name    TEXT NOT NULL,
  email        TEXT NOT NULL,
  status       TEXT NOT NULL,   -- processing | shipped | delivered | delayed
  carrier      TEXT,
  eta          TEXT,
  delivered_at TEXT,
  note         TEXT,
  items        TEXT NOT NULL,   -- JSON array of { title, format, price }
  total        REAL NOT NULL
);
CREATE TABLE returns (
  id           TEXT PRIMARY KEY,
  order_number TEXT NOT NULL UNIQUE REFERENCES orders(order_number),
  reason       TEXT NOT NULL,
  refund       REAL NOT NULL,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE tickets (
  id         TEXT PRIMARY KEY,
  reason     TEXT NOT NULL,
  summary    TEXT NOT NULL,
  email      TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
