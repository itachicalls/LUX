use chrono::{DateTime, Utc};
use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Side {
    Long,
    Short,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum OrderType {
    Market,
    Limit,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum OrderStatus {
    Open,
    Filled,
    PartiallyFilled,
    Cancelled,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum PositionStatus {
    Open,
    Closed,
    Liquidated,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum VaultHealthTier {
    Healthy,
    Caution,
    Critical,
    Emergency,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum TradeContext {
    Spot,
    Perp,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Order {
    pub id: Uuid,
    pub trader: String,
    pub token_mint: String,
    pub side: Side,
    pub order_type: OrderType,
    pub price: Decimal,
    pub size: Decimal,
    pub filled_size: Decimal,
    pub remaining_size: Decimal,
    pub status: OrderStatus,
    pub leverage: u32,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Position {
    pub id: Uuid,
    pub trader: String,
    pub token_mint: String,
    pub side: Side,
    pub size: Decimal,
    pub entry_price: Decimal,
    pub mark_price: Decimal,
    pub margin: Decimal,
    pub leverage: u32,
    pub liquidation_price: Decimal,
    pub unrealized_pnl: Decimal,
    pub realized_pnl: Decimal,
    pub funding_accrued: Decimal,
    pub status: PositionStatus,
    pub opened_at: DateTime<Utc>,
    pub last_funding_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Trade {
    pub id: Uuid,
    pub token_mint: String,
    pub buyer: String,
    pub seller: String,
    pub price: Decimal,
    pub size: Decimal,
    pub side: Side,
    pub fee: Decimal,
    pub timestamp: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TokenInfo {
    pub mint: String,
    pub name: String,
    pub symbol: String,
    pub creator: String,
    pub market_cap: Decimal,
    pub price: Decimal,
    pub volume_24h: Decimal,
    pub graduated: bool,
    pub created_at: DateTime<Utc>,
}

// ── Perps Config ──────────────────────────────────────────────────────

/// Per-token configuration set by the developer at launch time.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PerpsConfig {
    pub enabled: bool,
    pub initial_vault_deposit: Decimal,
    pub creator_fee_recipient: String,
}

impl Default for PerpsConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            initial_vault_deposit: Decimal::ZERO,
            creator_fee_recipient: String::new(),
        }
    }
}

// ── Fee Preference ────────────────────────────────────────────────────

/// User-chosen distribution of their fee slice (must sum to 10000 bps).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FeePreference {
    pub cashback_bps: u16,
    pub buyback_bps: u16,
    pub creator_reward_bps: u16,
}

impl FeePreference {
    pub fn is_valid(&self) -> bool {
        self.cashback_bps as u32 + self.buyback_bps as u32 + self.creator_reward_bps as u32
            == 10_000
    }
}

impl Default for FeePreference {
    fn default() -> Self {
        Self {
            cashback_bps: 3334,
            buyback_bps: 3333,
            creator_reward_bps: 3333,
        }
    }
}

// ── Fee Distribution ──────────────────────────────────────────────────

/// Computed fee split for a single trade, ready to be applied.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FeeDistribution {
    pub token_mint: String,
    pub total_fee: Decimal,
    pub vault_amount: Decimal,
    pub buyback_amount: Decimal,
    pub cashback_amount: Decimal,
    pub creator_reward_amount: Decimal,
    pub protocol_amount: Decimal,
    pub reserve_amount: Decimal,
    pub context: TradeContext,
}

// ── Buyback ───────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BuybackEvent {
    pub id: Uuid,
    pub token_mint: String,
    pub sol_spent: Decimal,
    pub tokens_bought: Decimal,
    pub tokens_burned: Decimal,
    pub execution_price: Decimal,
    pub timestamp: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BuybackQueueState {
    pub token_mint: String,
    pub pending_sol: Decimal,
    pub total_sol_spent: Decimal,
    pub total_tokens_burned: Decimal,
    pub last_execution: Option<DateTime<Utc>>,
}

// ── Vault State (extended) ────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultState {
    pub token_mint: String,
    pub balance: Decimal,
    pub max_open_interest: Decimal,
    pub current_long_oi: Decimal,
    pub current_short_oi: Decimal,
    pub max_leverage: u32,
    pub utilization: Decimal,
    pub health_tier: VaultHealthTier,
    pub initial_deposit: Decimal,
    pub fee_accumulated: Decimal,
    pub liquidation_accumulated: Decimal,
    pub perps_enabled: bool,
    pub created_at: DateTime<Utc>,
    pub solvency_ratio: Decimal,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserBalance {
    pub pubkey: String,
    pub deposited: Decimal,
    pub available: Decimal,
    pub locked_margin: Decimal,
    pub unrealized_pnl: Decimal,
    pub total_pnl: Decimal,
    pub points: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FundingRate {
    pub token_mint: String,
    pub rate: Decimal,
    pub mark_price: Decimal,
    pub index_price: Decimal,
    pub timestamp: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LeaderboardEntry {
    pub rank: u32,
    pub trader: String,
    pub pnl: Decimal,
    pub volume: Decimal,
    pub trades: u64,
    pub points: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type")]
pub enum WsMessage {
    #[serde(rename = "price_update")]
    PriceUpdate {
        mint: String,
        price: Decimal,
        volume: Decimal,
        timestamp: i64,
    },
    #[serde(rename = "trade")]
    Trade(Trade),
    #[serde(rename = "orderbook_update")]
    OrderbookUpdate {
        mint: String,
        bids: Vec<(Decimal, Decimal)>,
        asks: Vec<(Decimal, Decimal)>,
    },
    #[serde(rename = "position_update")]
    PositionUpdate(Position),
    #[serde(rename = "funding_rate")]
    FundingRateUpdate(FundingRate),
    #[serde(rename = "new_token")]
    NewToken(TokenInfo),
    #[serde(rename = "liquidation")]
    LiquidationEvent {
        trader: String,
        mint: String,
        side: Side,
        size: Decimal,
        price: Decimal,
    },
    #[serde(rename = "leaderboard")]
    LeaderboardUpdate {
        entries: Vec<LeaderboardEntry>,
    },
    #[serde(rename = "vault_health")]
    VaultHealthUpdate {
        mint: String,
        tier: VaultHealthTier,
        solvency: Decimal,
        balance: Decimal,
    },
    #[serde(rename = "buyback")]
    BuybackExecuted(BuybackEvent),
}
