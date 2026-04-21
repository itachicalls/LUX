use axum::{
    extract::{Path, State},
    http::StatusCode,
    response::IntoResponse,
    routing::{delete, get, post},
    Json, Router,
};
use chrono::Utc;
use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use tokio::sync::broadcast;
use uuid::Uuid;

use crate::db::models;
use crate::fees::buyback::BuybackEngine;
use crate::funding::calculator::FundingCalculator;
use crate::liquidation::engine::LiquidationEngine;
use crate::matching::engine::MatchingEngine;
use crate::oracle::twap::TwapOracle;
use crate::risk::engine::RiskEngine;
use crate::types::*;
use crate::vanity::VanityGrinder;

pub struct AppState {
    pub matching_engine: Arc<MatchingEngine>,
    pub risk_engine: Arc<RiskEngine>,
    pub liquidation_engine: Arc<LiquidationEngine>,
    pub oracle: Arc<TwapOracle>,
    pub funding: Arc<FundingCalculator>,
    pub buyback_engine: Arc<BuybackEngine>,
    pub db: sqlx::PgPool,
    pub ws_sender: broadcast::Sender<WsMessage>,
}

#[derive(Debug, thiserror::Error)]
pub enum ApiError {
    #[error("not found: {0}")]
    NotFound(String),
    #[error("bad request: {0}")]
    BadRequest(String),
    #[error("matching error: {0}")]
    Matching(#[from] crate::matching::engine::MatchingError),
    #[error("risk error: {0}")]
    Risk(#[from] crate::risk::engine::RiskError),
    #[error("db error: {0}")]
    Db(#[from] crate::db::models::DbError),
    #[error("internal error: {0}")]
    Internal(String),
}

impl IntoResponse for ApiError {
    fn into_response(self) -> axum::response::Response {
        let (status, message) = match &self {
            ApiError::NotFound(msg) => (StatusCode::NOT_FOUND, msg.clone()),
            ApiError::BadRequest(msg) => (StatusCode::BAD_REQUEST, msg.clone()),
            ApiError::Matching(e) => (StatusCode::BAD_REQUEST, e.to_string()),
            ApiError::Risk(e) => (StatusCode::BAD_REQUEST, e.to_string()),
            ApiError::Db(e) => (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
            ApiError::Internal(msg) => (StatusCode::INTERNAL_SERVER_ERROR, msg.clone()),
        };
        let body = serde_json::json!({ "error": message });
        (status, Json(body)).into_response()
    }
}

pub fn build_router(state: Arc<AppState>) -> Router {
    Router::new()
        // Token endpoints
        .route("/api/v1/tokens", get(list_tokens))
        .route("/api/v1/tokens/trending", get(trending_tokens))
        .route("/api/v1/tokens/grind", post(grind_vanity))
        .route("/api/v1/tokens/:mint", get(get_token))
        // Price / orderbook
        .route("/api/v1/prices/:mint", get(get_price))
        .route("/api/v1/orderbook/:mint", get(get_orderbook))
        // Orders
        .route("/api/v1/orders", post(submit_order))
        .route("/api/v1/orders/:id", delete(cancel_order))
        // Positions
        .route("/api/v1/positions/:trader", get(get_positions))
        // Account
        .route("/api/v1/account/deposit", post(deposit))
        .route("/api/v1/account/withdraw", post(withdraw))
        .route("/api/v1/account/:trader", get(get_balance))
        .route(
            "/api/v1/account/:trader/fee-preference",
            get(get_fee_preference),
        )
        .route("/api/v1/account/fee-preference", post(set_fee_preference))
        // Vaults
        .route("/api/v1/vaults/:mint", get(get_vault))
        // Funding
        .route("/api/v1/funding/:mint", get(get_funding))
        // Leaderboard
        .route("/api/v1/leaderboard", get(get_leaderboard))
        // Perps
        .route("/api/v1/perps/enable", post(enable_perps))
        .route("/api/v1/perps/:mint/vault", get(get_perps_vault))
        .route("/api/v1/perps/:mint/stats", get(get_perps_stats))
        // Buybacks
        .route("/api/v1/buybacks/:mint", get(get_buybacks))
        .route("/api/v1/buybacks", get(get_all_pending_buybacks))
        // WebSocket
        .route("/ws", get(crate::api::websocket::ws_handler))
        .with_state(state)
}

// ── Token Handlers ────────────────────────────────────────────────────

async fn list_tokens(
    State(state): State<Arc<AppState>>,
) -> Result<Json<Vec<TokenInfo>>, ApiError> {
    let tokens = models::get_all_tokens(&state.db).await?;
    Ok(Json(tokens))
}

async fn get_token(
    State(state): State<Arc<AppState>>,
    Path(mint): Path<String>,
) -> Result<Json<TokenInfo>, ApiError> {
    let token = models::get_token(&state.db, &mint)
        .await?
        .ok_or_else(|| ApiError::NotFound(format!("token {mint} not found")))?;
    Ok(Json(token))
}

async fn trending_tokens(
    State(state): State<Arc<AppState>>,
) -> Result<Json<Vec<TokenInfo>>, ApiError> {
    let tokens = models::get_trending_tokens(&state.db, 20).await?;
    Ok(Json(tokens))
}

async fn get_price(
    State(state): State<Arc<AppState>>,
    Path(mint): Path<String>,
) -> Json<serde_json::Value> {
    let spot = state.oracle.get_spot_price(&mint);
    let twap = state.oracle.get_twap(&mint);
    Json(serde_json::json!({
        "mint": mint,
        "spot": spot,
        "twap": twap
    }))
}

#[derive(Serialize)]
struct OrderbookSnapshot {
    mint: String,
    bids: Vec<(Decimal, Decimal)>,
    asks: Vec<(Decimal, Decimal)>,
}

async fn get_orderbook(
    State(state): State<Arc<AppState>>,
    Path(mint): Path<String>,
) -> Json<OrderbookSnapshot> {
    let (bids, asks) = state.matching_engine.get_orderbook_snapshot(&mint, 50);
    Json(OrderbookSnapshot { mint, bids, asks })
}

// ── Order Handlers ────────────────────────────────────────────────────

#[derive(Deserialize)]
struct SubmitOrderReq {
    trader: String,
    token_mint: String,
    side: Side,
    order_type: OrderType,
    price: Decimal,
    size: Decimal,
    leverage: u32,
    #[serde(default)]
    context: Option<TradeContext>,
}

async fn submit_order(
    State(state): State<Arc<AppState>>,
    Json(req): Json<SubmitOrderReq>,
) -> Result<Json<serde_json::Value>, ApiError> {
    let now = Utc::now();
    let order = Order {
        id: Uuid::new_v4(),
        trader: req.trader.clone(),
        token_mint: req.token_mint.clone(),
        side: req.side,
        order_type: req.order_type,
        price: req.price,
        size: req.size,
        filled_size: Decimal::ZERO,
        remaining_size: req.size,
        status: OrderStatus::Open,
        leverage: req.leverage,
        created_at: now,
        updated_at: now,
    };

    state.risk_engine.validate_order(&order)?;

    let trades = state.matching_engine.submit_order(order.clone())?;
    let trade_context = req.context.unwrap_or(TradeContext::Spot);

    for trade in &trades {
        state
            .oracle
            .record_trade(&trade.token_mint, trade.price, trade.size);

        // Distribute fees through the fee router
        let _dist = match trade_context {
            TradeContext::Spot => state.risk_engine.distribute_spot_fees(
                &trade.token_mint,
                &trade.buyer,
                trade.fee,
                &state.buyback_engine,
            ),
            TradeContext::Perp => state.risk_engine.distribute_perp_fees(
                &trade.token_mint,
                trade.fee,
                &state.buyback_engine,
            ),
        };

        let position = state.risk_engine.open_position(
            &trade.buyer,
            &trade.token_mint,
            Side::Long,
            trade.size,
            trade.price,
            req.leverage,
        );
        if let Ok(ref pos) = position {
            let _ = state
                .ws_sender
                .send(WsMessage::PositionUpdate(pos.clone()));
        }

        let _ = state.ws_sender.send(WsMessage::Trade(trade.clone()));
        let _ = models::insert_trade(&state.db, trade).await;
    }

    Ok(Json(serde_json::json!({
        "order_id": order.id,
        "status": order.status,
        "trades": trades.len(),
        "fills": trades.iter().map(|t| serde_json::json!({
            "price": t.price,
            "size": t.size,
            "fee": t.fee
        })).collect::<Vec<_>>()
    })))
}

async fn cancel_order(
    State(state): State<Arc<AppState>>,
    Path(id): Path<Uuid>,
) -> Result<Json<serde_json::Value>, ApiError> {
    let mut cancelled = None;
    for entry in state.risk_engine.vaults.iter() {
        let mint = entry.key();
        if let Ok(order) = state.matching_engine.cancel_order(mint, id) {
            cancelled = Some(order);
            break;
        }
    }

    if cancelled.is_none() {
        return Err(ApiError::NotFound(format!(
            "order {id} not found in any book"
        )));
    }

    let order = cancelled.unwrap();
    Ok(Json(serde_json::json!({
        "order_id": order.id,
        "status": "cancelled"
    })))
}

// ── Position Handlers ─────────────────────────────────────────────────

async fn get_positions(
    State(state): State<Arc<AppState>>,
    Path(trader): Path<String>,
) -> Json<Vec<Position>> {
    let positions = state.risk_engine.get_positions(&trader);
    Json(positions)
}

// ── Account Handlers ──────────────────────────────────────────────────

#[derive(Deserialize)]
struct DepositReq {
    trader: String,
    amount: Decimal,
}

async fn deposit(
    State(state): State<Arc<AppState>>,
    Json(req): Json<DepositReq>,
) -> Result<Json<UserBalance>, ApiError> {
    let balance = state.risk_engine.deposit(&req.trader, req.amount)?;
    let _ = models::upsert_user_balance(&state.db, &balance).await;
    Ok(Json(balance))
}

#[derive(Deserialize)]
struct WithdrawReq {
    trader: String,
    amount: Decimal,
}

async fn withdraw(
    State(state): State<Arc<AppState>>,
    Json(req): Json<WithdrawReq>,
) -> Result<Json<UserBalance>, ApiError> {
    let balance = state.risk_engine.withdraw(&req.trader, req.amount)?;
    let _ = models::upsert_user_balance(&state.db, &balance).await;
    Ok(Json(balance))
}

async fn get_balance(
    State(state): State<Arc<AppState>>,
    Path(trader): Path<String>,
) -> Result<Json<UserBalance>, ApiError> {
    let balance = state
        .risk_engine
        .get_balance(&trader)
        .ok_or_else(|| ApiError::NotFound(format!("user {trader} not found")))?;
    Ok(Json(balance))
}

// ── Fee Preference Handlers ───────────────────────────────────────────

#[derive(Deserialize)]
struct SetFeePreferenceReq {
    trader: String,
    cashback_bps: u16,
    buyback_bps: u16,
    creator_reward_bps: u16,
}

async fn set_fee_preference(
    State(state): State<Arc<AppState>>,
    Json(req): Json<SetFeePreferenceReq>,
) -> Result<Json<serde_json::Value>, ApiError> {
    let pref = FeePreference {
        cashback_bps: req.cashback_bps,
        buyback_bps: req.buyback_bps,
        creator_reward_bps: req.creator_reward_bps,
    };

    state
        .risk_engine
        .set_fee_preference(&req.trader, pref.clone())?;

    Ok(Json(serde_json::json!({
        "status": "ok",
        "preference": pref
    })))
}

async fn get_fee_preference(
    State(state): State<Arc<AppState>>,
    Path(trader): Path<String>,
) -> Json<FeePreference> {
    let pref = state.risk_engine.get_fee_preference(&trader);
    Json(pref)
}

// ── Vault Handlers ────────────────────────────────────────────────────

async fn get_vault(
    State(state): State<Arc<AppState>>,
    Path(mint): Path<String>,
) -> Result<Json<VaultState>, ApiError> {
    let vault = state
        .risk_engine
        .get_vault(&mint)
        .ok_or_else(|| ApiError::NotFound(format!("vault {mint} not found")))?;
    Ok(Json(vault))
}

// ── Perps Handlers ────────────────────────────────────────────────────

#[derive(Deserialize)]
struct EnablePerpsReq {
    token_mint: String,
    initial_deposit: Decimal,
    creator_fee_recipient: String,
}

async fn enable_perps(
    State(state): State<Arc<AppState>>,
    Json(req): Json<EnablePerpsReq>,
) -> Result<Json<VaultState>, ApiError> {
    if req.initial_deposit < Decimal::new(1, 0) {
        return Err(ApiError::BadRequest(
            "minimum vault deposit is 1 SOL".to_string(),
        ));
    }

    let vault = state.risk_engine.enable_perps(
        &req.token_mint,
        req.initial_deposit,
        req.creator_fee_recipient,
    )?;

    tracing::info!(
        mint = %req.token_mint,
        deposit = %req.initial_deposit,
        "perps enabled for token"
    );

    Ok(Json(vault))
}

async fn get_perps_vault(
    State(state): State<Arc<AppState>>,
    Path(mint): Path<String>,
) -> Result<Json<serde_json::Value>, ApiError> {
    let vault = state
        .risk_engine
        .get_vault(&mint)
        .ok_or_else(|| ApiError::NotFound(format!("vault {mint} not found")))?;

    if !vault.perps_enabled {
        return Err(ApiError::BadRequest(format!(
            "perps not enabled for {mint}"
        )));
    }

    let buyback_state = state.buyback_engine.get_queue_state(&mint);

    Ok(Json(serde_json::json!({
        "vault": vault,
        "buyback": buyback_state,
    })))
}

#[derive(Serialize)]
struct PerpsStats {
    token_mint: String,
    perps_enabled: bool,
    vault_balance: Decimal,
    health_tier: VaultHealthTier,
    solvency_ratio: Decimal,
    max_leverage: u32,
    total_long_oi: Decimal,
    total_short_oi: Decimal,
    max_oi: Decimal,
    utilization: Decimal,
    fee_accumulated: Decimal,
    pending_buyback_sol: Decimal,
    total_buyback_burned: Decimal,
}

async fn get_perps_stats(
    State(state): State<Arc<AppState>>,
    Path(mint): Path<String>,
) -> Result<Json<PerpsStats>, ApiError> {
    let vault = state
        .risk_engine
        .get_vault(&mint)
        .ok_or_else(|| ApiError::NotFound(format!("vault {mint} not found")))?;

    let buyback = state.buyback_engine.get_queue_state(&mint);

    Ok(Json(PerpsStats {
        token_mint: mint,
        perps_enabled: vault.perps_enabled,
        vault_balance: vault.balance,
        health_tier: vault.health_tier,
        solvency_ratio: vault.solvency_ratio,
        max_leverage: vault.max_leverage,
        total_long_oi: vault.current_long_oi,
        total_short_oi: vault.current_short_oi,
        max_oi: vault.max_open_interest,
        utilization: vault.utilization,
        fee_accumulated: vault.fee_accumulated,
        pending_buyback_sol: buyback
            .as_ref()
            .map(|b| b.pending_sol)
            .unwrap_or(Decimal::ZERO),
        total_buyback_burned: buyback
            .as_ref()
            .map(|b| b.total_tokens_burned)
            .unwrap_or(Decimal::ZERO),
    }))
}

// ── Buyback Handlers ──────────────────────────────────────────────────

async fn get_buybacks(
    State(state): State<Arc<AppState>>,
    Path(mint): Path<String>,
) -> Json<serde_json::Value> {
    let queue_state = state.buyback_engine.get_queue_state(&mint);
    let history = state.buyback_engine.get_history(&mint);

    Json(serde_json::json!({
        "queue": queue_state,
        "history": history,
    }))
}

async fn get_all_pending_buybacks(
    State(state): State<Arc<AppState>>,
) -> Json<Vec<BuybackQueueState>> {
    Json(state.buyback_engine.get_all_pending())
}

// ── Funding Handler ───────────────────────────────────────────────────

async fn get_funding(
    State(state): State<Arc<AppState>>,
    Path(mint): Path<String>,
) -> Result<Json<FundingRate>, ApiError> {
    let rate = state
        .funding
        .get_current_rate(&mint)
        .ok_or_else(|| ApiError::NotFound(format!("funding rate for {mint} not found")))?;
    Ok(Json(rate))
}

// ── Leaderboard Handler ──────────────────────────────────────────────

async fn get_leaderboard(
    State(state): State<Arc<AppState>>,
) -> Result<Json<Vec<LeaderboardEntry>>, ApiError> {
    let entries = models::get_leaderboard(&state.db, 100).await?;
    Ok(Json(entries))
}

// ── Vanity Grinder ────────────────────────────────────────────────────

#[derive(Serialize)]
struct GrindResult {
    pubkey: String,
    secret_key: String,
}

async fn grind_vanity() -> Json<GrindResult> {
    let cpus = num_cpus::get().max(1);
    let kp = tokio::task::spawn_blocking(move || VanityGrinder::grind_parallel(cpus))
        .await
        .expect("grind task panicked");
    Json(GrindResult {
        pubkey: kp.pubkey_b58.clone(),
        secret_key: kp.secret_b58(),
    })
}
