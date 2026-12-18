ALTER TABLE wallets ADD COLUMN coins BIGINT NOT NULL DEFAULT 0 CHECK (coins >= 0);
CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  ref TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product TEXT NOT NULL,
  kind TEXT NOT NULL,
  qty BIGINT NOT NULL DEFAULT 0,
  amount_ngn BIGINT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_payment',
  pay_ref TEXT UNIQUE,
  proof TEXT,
  reason TEXT,
  decided_by TEXT,
  delivered INTEGER NOT NULL DEFAULT 0,
  refunded INTEGER NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL,
  submitted_at BIGINT,
  decided_at BIGINT
);
CREATE INDEX idx_orders_status ON orders(status, created_at DESC);
CREATE INDEX idx_orders_user ON orders(user_id, created_at DESC);
CREATE TABLE premium (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tier TEXT NOT NULL,
  expires_at BIGINT,
  order_id TEXT,
  PRIMARY KEY (user_id, tier)
);
CREATE TABLE payouts (
  id TEXT PRIMARY KEY,
  amount_ngn BIGINT NOT NULL,
  note TEXT,
  by_user TEXT NOT NULL,
  created_at BIGINT NOT NULL
);
CREATE TABLE policy_acceptance (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version TEXT NOT NULL,
  accepted_at BIGINT NOT NULL,
  PRIMARY KEY (user_id, version)
);
