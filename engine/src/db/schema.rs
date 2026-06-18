pub const CREATE_TABLES: &str = "
CREATE TABLE IF NOT EXISTS tokens (
    mint TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    symbol TEXT NOT NULL,
    creator TEXT NOT NULL,
    uri TEXT,
    graduated BOOLEAN DEFAULT FALSE,
    market_cap NUMERIC DEFAULT 0,
    price NUMERIC DEFAULT 0,
    volume_24h NUMERIC DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS trades (
    id UUID PRIMARY KEY,
    token_mint TEXT NOT NULL REFERENCES tokens(mint),
    buyer TEXT NOT NULL,
    seller TEXT NOT NULL,
    price NUMERIC NOT NULL,
    size NUMERIC NOT NULL,
    side TEXT NOT NULL,
    fee NUMERIC NOT NULL,
    is_perp BOOLEAN DEFAULT FALSE,
    timestamp TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS positions (
    id UUID PRIMARY KEY,
    trader TEXT NOT NULL,
    token_mint TEXT NOT NULL REFERENCES tokens(mint),
    side TEXT NOT NULL,
    size NUMERIC NOT NULL,
    entry_price NUMERIC NOT NULL,
    margin NUMERIC NOT NULL,
    leverage INTEGER NOT NULL,
    liquidation_price NUMERIC NOT NULL,
    unrealized_pnl NUMERIC DEFAULT 0,
    realized_pnl NUMERIC DEFAULT 0,
    funding_accrued NUMERIC DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'open',
    opened_at TIMESTAMPTZ DEFAULT NOW(),
    closed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS user_balances (
    pubkey TEXT PRIMARY KEY,
    deposited NUMERIC DEFAULT 0,
    available NUMERIC DEFAULT 0,
    locked_margin NUMERIC DEFAULT 0,
    total_pnl NUMERIC DEFAULT 0,
    points BIGINT DEFAULT 0,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vault_states (
    token_mint TEXT PRIMARY KEY REFERENCES tokens(mint),
    balance NUMERIC DEFAULT 0,
    dev_deposit NUMERIC DEFAULT 0,
    initial_deposit NUMERIC DEFAULT 0,
    fee_accumulated NUMERIC DEFAULT 0,
    liquidation_accumulated NUMERIC DEFAULT 0,
    max_oi NUMERIC DEFAULT 0,
    current_long_oi NUMERIC DEFAULT 0,
    current_short_oi NUMERIC DEFAULT 0,
    max_leverage INTEGER DEFAULT 2,
    perps_enabled BOOLEAN DEFAULT FALSE,
    creator_fee_recipient TEXT DEFAULT '',
    health_tier TEXT DEFAULT 'Healthy',
    protocol_fees NUMERIC DEFAULT 0,
    creator_rewards NUMERIC DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS buyback_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    token_mint TEXT NOT NULL REFERENCES tokens(mint),
    sol_spent NUMERIC NOT NULL,
    tokens_bought NUMERIC NOT NULL,
    tokens_burned NUMERIC NOT NULL,
    execution_price NUMERIC NOT NULL,
    timestamp TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fee_preferences (
    trader TEXT PRIMARY KEY,
    cashback_bps INTEGER DEFAULT 3334,
    buyback_bps INTEGER DEFAULT 3333,
    creator_reward_bps INTEGER DEFAULT 3333,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS funding_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    token_mint TEXT NOT NULL REFERENCES tokens(mint),
    rate NUMERIC NOT NULL,
    mark_price NUMERIC NOT NULL,
    index_price NUMERIC NOT NULL,
    timestamp TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS leaderboard (
    trader TEXT PRIMARY KEY,
    pnl NUMERIC DEFAULT 0,
    volume NUMERIC DEFAULT 0,
    trades BIGINT DEFAULT 0,
    points BIGINT DEFAULT 0,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trades_mint ON trades(token_mint);
CREATE INDEX IF NOT EXISTS idx_trades_timestamp ON trades(timestamp);
CREATE INDEX IF NOT EXISTS idx_positions_trader ON positions(trader);
CREATE INDEX IF NOT EXISTS idx_positions_mint ON positions(token_mint);
CREATE INDEX IF NOT EXISTS idx_positions_status ON positions(status);
CREATE INDEX IF NOT EXISTS idx_funding_mint ON funding_history(token_mint);
CREATE INDEX IF NOT EXISTS idx_buyback_mint ON buyback_history(token_mint);
CREATE INDEX IF NOT EXISTS idx_buyback_timestamp ON buyback_history(timestamp);

-- Cached X follower edges for Lux Social intel (batch-ingested; Next provider reads here when DATABASE_URL is set)
CREATE TABLE IF NOT EXISTS lux_social_follower_edges (
    target_handle TEXT NOT NULL,
    follower_handle TEXT NOT NULL,
    snapshot_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (target_handle, follower_handle)
);
CREATE INDEX IF NOT EXISTS lux_social_follower_edges_target_idx ON lux_social_follower_edges (target_handle);
";
