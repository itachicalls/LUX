use rust_decimal::Decimal;
use sqlx::PgPool;
use uuid::Uuid;

use crate::types::{
    FundingRate, LeaderboardEntry, Side, TokenInfo, Trade, UserBalance, VaultState,
};

#[derive(Debug, thiserror::Error)]
pub enum DbError {
    #[error("database error: {0}")]
    Sqlx(#[from] sqlx::Error),
    #[error("record not found")]
    NotFound,
}

pub async fn insert_token(pool: &PgPool, token: &TokenInfo) -> Result<(), DbError> {
    sqlx::query(
        r#"INSERT INTO tokens (mint, name, symbol, creator, graduated, market_cap, price, volume_24h, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT (mint) DO UPDATE SET
             market_cap = EXCLUDED.market_cap,
             price = EXCLUDED.price,
             volume_24h = EXCLUDED.volume_24h,
             graduated = EXCLUDED.graduated"#,
    )
    .bind(&token.mint)
    .bind(&token.name)
    .bind(&token.symbol)
    .bind(&token.creator)
    .bind(token.graduated)
    .bind(token.market_cap)
    .bind(token.price)
    .bind(token.volume_24h)
    .bind(token.created_at)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn get_token(pool: &PgPool, mint: &str) -> Result<Option<TokenInfo>, DbError> {
    let row = sqlx::query_as::<_, TokenRow>(
        "SELECT mint, name, symbol, creator, graduated, market_cap, price, volume_24h, created_at FROM tokens WHERE mint = $1",
    )
    .bind(mint)
    .fetch_optional(pool)
    .await?;
    Ok(row.map(Into::into))
}

pub async fn get_all_tokens(pool: &PgPool) -> Result<Vec<TokenInfo>, DbError> {
    let rows = sqlx::query_as::<_, TokenRow>(
        "SELECT mint, name, symbol, creator, graduated, market_cap, price, volume_24h, created_at FROM tokens ORDER BY created_at DESC",
    )
    .fetch_all(pool)
    .await?;
    Ok(rows.into_iter().map(Into::into).collect())
}

pub async fn get_trending_tokens(pool: &PgPool, limit: i64) -> Result<Vec<TokenInfo>, DbError> {
    let rows = sqlx::query_as::<_, TokenRow>(
        "SELECT mint, name, symbol, creator, graduated, market_cap, price, volume_24h, created_at FROM tokens ORDER BY volume_24h DESC LIMIT $1",
    )
    .bind(limit)
    .fetch_all(pool)
    .await?;
    Ok(rows.into_iter().map(Into::into).collect())
}

pub async fn insert_trade(pool: &PgPool, trade: &Trade) -> Result<(), DbError> {
    let side_str = match trade.side {
        Side::Long => "Long",
        Side::Short => "Short",
    };
    sqlx::query(
        r#"INSERT INTO trades (id, token_mint, buyer, seller, price, size, side, fee, timestamp)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)"#,
    )
    .bind(trade.id)
    .bind(&trade.token_mint)
    .bind(&trade.buyer)
    .bind(&trade.seller)
    .bind(trade.price)
    .bind(trade.size)
    .bind(side_str)
    .bind(trade.fee)
    .bind(trade.timestamp)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn get_trades(
    pool: &PgPool,
    mint: &str,
    limit: i64,
) -> Result<Vec<Trade>, DbError> {
    let rows = sqlx::query_as::<_, TradeRow>(
        "SELECT id, token_mint, buyer, seller, price, size, side, fee, timestamp FROM trades WHERE token_mint = $1 ORDER BY timestamp DESC LIMIT $2",
    )
    .bind(mint)
    .bind(limit)
    .fetch_all(pool)
    .await?;
    Ok(rows.into_iter().map(Into::into).collect())
}

pub async fn upsert_position(pool: &PgPool, pos: &crate::types::Position) -> Result<(), DbError> {
    let side_str = match pos.side {
        Side::Long => "Long",
        Side::Short => "Short",
    };
    let status_str = match pos.status {
        crate::types::PositionStatus::Open => "open",
        crate::types::PositionStatus::Closed => "closed",
        crate::types::PositionStatus::Liquidated => "liquidated",
    };
    let closed_at = if pos.status != crate::types::PositionStatus::Open {
        Some(chrono::Utc::now())
    } else {
        None
    };
    sqlx::query(
        r#"INSERT INTO positions (id, trader, token_mint, side, size, entry_price, margin, leverage, liquidation_price, unrealized_pnl, realized_pnl, funding_accrued, status, opened_at, closed_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
           ON CONFLICT (id) DO UPDATE SET
             size = EXCLUDED.size,
             unrealized_pnl = EXCLUDED.unrealized_pnl,
             realized_pnl = EXCLUDED.realized_pnl,
             funding_accrued = EXCLUDED.funding_accrued,
             status = EXCLUDED.status,
             closed_at = EXCLUDED.closed_at"#,
    )
    .bind(pos.id)
    .bind(&pos.trader)
    .bind(&pos.token_mint)
    .bind(side_str)
    .bind(pos.size)
    .bind(pos.entry_price)
    .bind(pos.margin)
    .bind(pos.leverage as i32)
    .bind(pos.liquidation_price)
    .bind(pos.unrealized_pnl)
    .bind(pos.realized_pnl)
    .bind(pos.funding_accrued)
    .bind(status_str)
    .bind(pos.opened_at)
    .bind(closed_at)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn get_positions_by_trader(
    pool: &PgPool,
    trader: &str,
) -> Result<Vec<crate::types::Position>, DbError> {
    let rows = sqlx::query_as::<_, PositionRow>(
        "SELECT id, trader, token_mint, side, size, entry_price, margin, leverage, liquidation_price, unrealized_pnl, realized_pnl, funding_accrued, status, opened_at FROM positions WHERE trader = $1 AND status = 'open' ORDER BY opened_at DESC",
    )
    .bind(trader)
    .fetch_all(pool)
    .await?;
    Ok(rows.into_iter().map(Into::into).collect())
}

pub async fn upsert_user_balance(pool: &PgPool, bal: &UserBalance) -> Result<(), DbError> {
    sqlx::query(
        r#"INSERT INTO user_balances (pubkey, deposited, available, locked_margin, total_pnl, points, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, NOW())
           ON CONFLICT (pubkey) DO UPDATE SET
             deposited = EXCLUDED.deposited,
             available = EXCLUDED.available,
             locked_margin = EXCLUDED.locked_margin,
             total_pnl = EXCLUDED.total_pnl,
             points = EXCLUDED.points,
             updated_at = NOW()"#,
    )
    .bind(&bal.pubkey)
    .bind(bal.deposited)
    .bind(bal.available)
    .bind(bal.locked_margin)
    .bind(bal.total_pnl)
    .bind(bal.points as i64)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn get_user_balance(pool: &PgPool, pubkey: &str) -> Result<Option<UserBalance>, DbError> {
    let row = sqlx::query_as::<_, UserBalanceRow>(
        "SELECT pubkey, deposited, available, locked_margin, total_pnl, points FROM user_balances WHERE pubkey = $1",
    )
    .bind(pubkey)
    .fetch_optional(pool)
    .await?;
    Ok(row.map(Into::into))
}

pub async fn upsert_vault_state(pool: &PgPool, vault: &VaultState) -> Result<(), DbError> {
    sqlx::query(
        r#"INSERT INTO vault_states (token_mint, balance, max_oi, current_long_oi, current_short_oi, max_leverage, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, NOW())
           ON CONFLICT (token_mint) DO UPDATE SET
             balance = EXCLUDED.balance,
             max_oi = EXCLUDED.max_oi,
             current_long_oi = EXCLUDED.current_long_oi,
             current_short_oi = EXCLUDED.current_short_oi,
             max_leverage = EXCLUDED.max_leverage,
             updated_at = NOW()"#,
    )
    .bind(&vault.token_mint)
    .bind(vault.balance)
    .bind(vault.max_open_interest)
    .bind(vault.current_long_oi)
    .bind(vault.current_short_oi)
    .bind(vault.max_leverage as i32)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn insert_funding(pool: &PgPool, rate: &FundingRate) -> Result<(), DbError> {
    sqlx::query(
        r#"INSERT INTO funding_history (token_mint, rate, mark_price, index_price, timestamp)
           VALUES ($1, $2, $3, $4, $5)"#,
    )
    .bind(&rate.token_mint)
    .bind(rate.rate)
    .bind(rate.mark_price)
    .bind(rate.index_price)
    .bind(rate.timestamp)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn upsert_leaderboard(pool: &PgPool, entry: &LeaderboardEntry) -> Result<(), DbError> {
    sqlx::query(
        r#"INSERT INTO leaderboard (trader, pnl, volume, trades, points, updated_at)
           VALUES ($1, $2, $3, $4, $5, NOW())
           ON CONFLICT (trader) DO UPDATE SET
             pnl = EXCLUDED.pnl,
             volume = EXCLUDED.volume,
             trades = EXCLUDED.trades,
             points = EXCLUDED.points,
             updated_at = NOW()"#,
    )
    .bind(&entry.trader)
    .bind(entry.pnl)
    .bind(entry.volume)
    .bind(entry.trades as i64)
    .bind(entry.points as i64)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn get_leaderboard(pool: &PgPool, limit: i64) -> Result<Vec<LeaderboardEntry>, DbError> {
    let rows = sqlx::query_as::<_, LeaderboardRow>(
        "SELECT trader, pnl, volume, trades, points FROM leaderboard ORDER BY pnl DESC LIMIT $1",
    )
    .bind(limit)
    .fetch_all(pool)
    .await?;
    Ok(rows
        .into_iter()
        .enumerate()
        .map(|(i, r)| LeaderboardEntry {
            rank: (i + 1) as u32,
            trader: r.trader,
            pnl: r.pnl,
            volume: r.volume,
            trades: r.trades as u64,
            points: r.points as u64,
        })
        .collect())
}

// ── Row types for sqlx::FromRow ──────────────────────────────────────

#[derive(sqlx::FromRow)]
struct TokenRow {
    mint: String,
    name: String,
    symbol: String,
    creator: String,
    graduated: Option<bool>,
    market_cap: Option<Decimal>,
    price: Option<Decimal>,
    volume_24h: Option<Decimal>,
    created_at: Option<chrono::DateTime<chrono::Utc>>,
}

impl From<TokenRow> for TokenInfo {
    fn from(r: TokenRow) -> Self {
        Self {
            mint: r.mint,
            name: r.name,
            symbol: r.symbol,
            creator: r.creator,
            market_cap: r.market_cap.unwrap_or_default(),
            price: r.price.unwrap_or_default(),
            volume_24h: r.volume_24h.unwrap_or_default(),
            graduated: r.graduated.unwrap_or(false),
            created_at: r.created_at.unwrap_or_else(chrono::Utc::now),
        }
    }
}

#[derive(sqlx::FromRow)]
struct TradeRow {
    id: Uuid,
    token_mint: String,
    buyer: String,
    seller: String,
    price: Decimal,
    size: Decimal,
    side: String,
    fee: Decimal,
    timestamp: Option<chrono::DateTime<chrono::Utc>>,
}

impl From<TradeRow> for Trade {
    fn from(r: TradeRow) -> Self {
        Self {
            id: r.id,
            token_mint: r.token_mint,
            buyer: r.buyer,
            seller: r.seller,
            price: r.price,
            size: r.size,
            side: match r.side.as_str() {
                "Short" => Side::Short,
                _ => Side::Long,
            },
            fee: r.fee,
            timestamp: r.timestamp.unwrap_or_else(chrono::Utc::now),
        }
    }
}

#[derive(sqlx::FromRow)]
struct PositionRow {
    id: Uuid,
    trader: String,
    token_mint: String,
    side: String,
    size: Decimal,
    entry_price: Decimal,
    margin: Decimal,
    leverage: i32,
    liquidation_price: Decimal,
    unrealized_pnl: Option<Decimal>,
    realized_pnl: Option<Decimal>,
    funding_accrued: Option<Decimal>,
    status: String,
    opened_at: Option<chrono::DateTime<chrono::Utc>>,
}

impl From<PositionRow> for crate::types::Position {
    fn from(r: PositionRow) -> Self {
        let now = chrono::Utc::now();
        Self {
            id: r.id,
            trader: r.trader,
            token_mint: r.token_mint,
            side: match r.side.as_str() {
                "Short" => Side::Short,
                _ => Side::Long,
            },
            size: r.size,
            entry_price: r.entry_price,
            mark_price: r.entry_price,
            margin: r.margin,
            leverage: r.leverage as u32,
            liquidation_price: r.liquidation_price,
            unrealized_pnl: r.unrealized_pnl.unwrap_or_default(),
            realized_pnl: r.realized_pnl.unwrap_or_default(),
            funding_accrued: r.funding_accrued.unwrap_or_default(),
            status: match r.status.as_str() {
                "closed" => crate::types::PositionStatus::Closed,
                "liquidated" => crate::types::PositionStatus::Liquidated,
                _ => crate::types::PositionStatus::Open,
            },
            opened_at: r.opened_at.unwrap_or(now),
            last_funding_at: r.opened_at.unwrap_or(now),
        }
    }
}

#[derive(sqlx::FromRow)]
struct UserBalanceRow {
    pubkey: String,
    deposited: Option<Decimal>,
    available: Option<Decimal>,
    locked_margin: Option<Decimal>,
    total_pnl: Option<Decimal>,
    points: Option<i64>,
}

impl From<UserBalanceRow> for UserBalance {
    fn from(r: UserBalanceRow) -> Self {
        Self {
            pubkey: r.pubkey,
            deposited: r.deposited.unwrap_or_default(),
            available: r.available.unwrap_or_default(),
            locked_margin: r.locked_margin.unwrap_or_default(),
            unrealized_pnl: Decimal::ZERO,
            total_pnl: r.total_pnl.unwrap_or_default(),
            points: r.points.unwrap_or(0) as u64,
        }
    }
}

#[derive(sqlx::FromRow)]
struct LeaderboardRow {
    trader: String,
    pnl: Decimal,
    volume: Decimal,
    trades: i64,
    points: i64,
}
