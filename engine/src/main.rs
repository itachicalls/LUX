mod api;
mod db;
mod fees;
mod funding;
mod liquidation;
mod matching;
mod oracle;
mod risk;
mod types;
mod vanity;

use std::sync::Arc;
use tokio::sync::broadcast;
use tower_http::cors::{Any, CorsLayer};
use tracing_subscriber::EnvFilter;

use api::rest::{build_router, AppState};
use fees::buyback::BuybackEngine;
use funding::calculator::FundingCalculator;
use liquidation::engine::LiquidationEngine;
use matching::engine::MatchingEngine;
use oracle::twap::TwapOracle;
use risk::engine::RiskEngine;
use types::WsMessage;

#[tokio::main]
async fn main() {
    dotenvy::dotenv().ok();

    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .init();

    let database_url = std::env::var("DATABASE_URL")
        .unwrap_or_else(|_| "postgres://lux:luxpass@localhost:5432/lux_engine".to_string());

    let db = sqlx::postgres::PgPoolOptions::new()
        .max_connections(20)
        .connect(&database_url)
        .await
        .expect("failed to connect to PostgreSQL");

    tracing::info!("connected to PostgreSQL");

    sqlx::query(db::schema::CREATE_TABLES)
        .execute(&db)
        .await
        .expect("failed to run schema migration");

    tracing::info!("schema migration complete");

    let matching_engine = Arc::new(MatchingEngine::new());
    let risk_engine = Arc::new(RiskEngine::new());
    let liquidation_engine = Arc::new(LiquidationEngine::new(Arc::clone(&risk_engine)));
    let oracle = Arc::new(TwapOracle::new(300));
    let funding = Arc::new(FundingCalculator::new());
    let buyback_engine = Arc::new(BuybackEngine::new());

    let (ws_sender, _) = broadcast::channel::<WsMessage>(10_000);

    let state = Arc::new(AppState {
        matching_engine: Arc::clone(&matching_engine),
        risk_engine: Arc::clone(&risk_engine),
        liquidation_engine: Arc::clone(&liquidation_engine),
        oracle: Arc::clone(&oracle),
        funding: Arc::clone(&funding),
        buyback_engine: Arc::clone(&buyback_engine),
        db: db.clone(),
        ws_sender: ws_sender.clone(),
    });

    // Background: liquidation checker (1s interval)
    {
        let risk = Arc::clone(&risk_engine);
        let liq = Arc::clone(&liquidation_engine);
        let oracle = Arc::clone(&oracle);
        let ws = ws_sender.clone();
        tokio::spawn(async move {
            let mut interval = tokio::time::interval(std::time::Duration::from_secs(1));
            loop {
                interval.tick().await;
                let prices = oracle.get_all_prices();
                if prices.is_empty() {
                    continue;
                }
                risk.update_mark_prices(&prices);
                let to_liquidate = liq.check_liquidations(&prices);
                for pos_id in to_liquidate {
                    if let Some(price) = risk
                        .positions
                        .get(&pos_id)
                        .and_then(|p| prices.get(&p.token_mint).copied())
                    {
                        match liq.execute_liquidation(pos_id, price) {
                            Ok(result) => {
                                tracing::warn!(
                                    trader = %result.trader,
                                    mint = %result.token_mint,
                                    size = %result.size,
                                    vault_portion = %result.vault_portion,
                                    liquidator_reward = %result.liquidator_reward,
                                    "liquidation executed (60/30/10 split)"
                                );
                                let _ = ws.send(WsMessage::LiquidationEvent {
                                    trader: result.trader,
                                    mint: result.token_mint,
                                    side: result.side,
                                    size: result.size,
                                    price: result.mark_price,
                                });
                            }
                            Err(e) => {
                                tracing::debug!("liquidation skipped: {e}");
                            }
                        }
                    }
                }

                // Check for ADL across all vaults
                let adl_results = liq.check_all_vaults_for_adl();
                for (mint, reduced) in adl_results {
                    tracing::warn!(
                        mint = %mint,
                        positions_reduced = reduced.len(),
                        "ADL triggered due to vault emergency"
                    );
                }
            }
        });
    }

    // Background: mark price updater (1s interval)
    {
        let risk = Arc::clone(&risk_engine);
        let oracle = Arc::clone(&oracle);
        let ws = ws_sender.clone();
        tokio::spawn(async move {
            let mut interval = tokio::time::interval(std::time::Duration::from_secs(1));
            loop {
                interval.tick().await;
                let prices = oracle.get_all_prices();
                risk.update_mark_prices(&prices);
                for (mint, price) in &prices {
                    let spot = oracle.get_spot_price(mint).unwrap_or(*price);
                    let _ = ws.send(WsMessage::PriceUpdate {
                        mint: mint.clone(),
                        price: spot,
                        volume: rust_decimal::Decimal::ZERO,
                        timestamp: chrono::Utc::now().timestamp(),
                    });
                }
            }
        });
    }

    // Background: funding rate applicator (1h interval)
    {
        let risk = Arc::clone(&risk_engine);
        let oracle = Arc::clone(&oracle);
        let funding = Arc::clone(&funding);
        let ws = ws_sender.clone();
        let db = db.clone();
        tokio::spawn(async move {
            let mut interval = tokio::time::interval(std::time::Duration::from_secs(3600));
            loop {
                interval.tick().await;
                let payments = funding.apply_funding(&risk, &oracle);
                if !payments.is_empty() {
                    let total_vault_tax: rust_decimal::Decimal =
                        payments.iter().map(|p| p.vault_tax).sum();
                    tracing::info!(
                        count = payments.len(),
                        vault_tax = %total_vault_tax,
                        "funding payments applied (with 10% vault tax)"
                    );
                }
                for rate in funding.get_all_rates() {
                    let _ = ws.send(WsMessage::FundingRateUpdate(rate.clone()));
                    let _ = db::models::insert_funding(&db, &rate).await;
                }
            }
        });
    }

    // Background: buyback execution loop (10min interval)
    {
        let buyback = Arc::clone(&buyback_engine);
        let oracle = Arc::clone(&oracle);
        let ws = ws_sender.clone();
        tokio::spawn(async move {
            let mut interval = tokio::time::interval(std::time::Duration::from_secs(600));
            loop {
                interval.tick().await;
                let ready = buyback.get_ready_tokens();
                for (mint, pending_sol) in ready {
                    let current_price = oracle
                        .get_spot_price(&mint)
                        .unwrap_or(rust_decimal::Decimal::ZERO);

                    if current_price <= rust_decimal::Decimal::ZERO {
                        continue;
                    }

                    if let Some(event) = buyback.execute_buyback(&mint, current_price) {
                        tracing::info!(
                            mint = %mint,
                            sol_spent = %event.sol_spent,
                            tokens_burned = %event.tokens_burned,
                            price = %event.execution_price,
                            "buyback executed"
                        );
                        let _ = ws.send(WsMessage::BuybackExecuted(event));
                    }
                }
            }
        });
    }

    // Background: vault health monitor (5s interval)
    {
        let risk = Arc::clone(&risk_engine);
        let ws = ws_sender.clone();
        tokio::spawn(async move {
            let mut interval = tokio::time::interval(std::time::Duration::from_secs(5));
            loop {
                interval.tick().await;
                let health_data = risk.get_all_vault_health();
                for (mint, tier, solvency, balance) in health_data {
                    let _ = ws.send(WsMessage::VaultHealthUpdate {
                        mint: mint.clone(),
                        tier,
                        solvency,
                        balance,
                    });

                    match tier {
                        types::VaultHealthTier::Caution => {
                            tracing::warn!(
                                mint = %mint,
                                solvency = %solvency,
                                "vault health: CAUTION"
                            );
                        }
                        types::VaultHealthTier::Critical => {
                            tracing::error!(
                                mint = %mint,
                                solvency = %solvency,
                                "vault health: CRITICAL - leverage reduced to 2x"
                            );
                        }
                        types::VaultHealthTier::Emergency => {
                            tracing::error!(
                                mint = %mint,
                                solvency = %solvency,
                                "vault health: EMERGENCY - new positions blocked, ADL active"
                            );
                        }
                        _ => {}
                    }
                }
            }
        });
    }

    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods(Any)
        .allow_headers(Any);

    let app = build_router(state).layer(cors);

    let addr = "0.0.0.0:3001";
    tracing::info!("LUX Engine started on port 3001");
    tracing::info!("perps model: self-funding vault with 60/30/10 liquidation split");
    tracing::info!("buyback engine: TWAP execution every 10 minutes");
    tracing::info!("vault health monitor: checking every 5 seconds");
    tracing::info!("funding vault tax: 10% of all funding payments");

    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .expect("failed to bind to port 3001");
    axum::serve(listener, app)
        .await
        .expect("server error");
}
