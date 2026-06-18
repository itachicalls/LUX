-- Smart intelligence graph (separate from lux_engine trading tables).
-- Run: npm run migrate (from services/smart-followers)

CREATE TABLE IF NOT EXISTS smart_accounts (
    id SERIAL PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    weight DOUBLE PRECISION NOT NULL DEFAULT 1,
    category TEXT NOT NULL DEFAULT 'unknown',
    last_sync_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS accounts (
    id SERIAL PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS follows (
    smart_account_id INTEGER NOT NULL REFERENCES smart_accounts (id) ON DELETE CASCADE,
    target_account_id INTEGER NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (smart_account_id, target_account_id)
);

CREATE INDEX IF NOT EXISTS follows_target_idx ON follows (target_account_id);
CREATE INDEX IF NOT EXISTS follows_smart_idx ON follows (smart_account_id);

CREATE TABLE IF NOT EXISTS account_meta (
    account_id INTEGER PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
    last_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
