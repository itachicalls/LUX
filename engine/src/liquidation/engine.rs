use rust_decimal::Decimal;
use rust_decimal_macros::dec;
use std::collections::HashMap;
use std::sync::Arc;
use uuid::Uuid;

use crate::risk::engine::RiskEngine;
use crate::types::{Position, PositionStatus, Side, VaultHealthTier};

#[derive(Debug, Clone)]
pub struct LiquidationResult {
    pub position_id: Uuid,
    pub trader: String,
    pub token_mint: String,
    pub side: Side,
    pub size: Decimal,
    pub entry_price: Decimal,
    pub mark_price: Decimal,
    pub penalty: Decimal,
    pub liquidator_reward: Decimal,
    pub vault_portion: Decimal,
    pub protocol_portion: Decimal,
    pub remaining_margin: Decimal,
}

#[derive(Debug, thiserror::Error)]
pub enum LiquidationError {
    #[error("position not found: {0}")]
    PositionNotFound(Uuid),
    #[error("position not liquidatable")]
    NotLiquidatable,
    #[error("risk engine error: {0}")]
    RiskError(#[from] crate::risk::engine::RiskError),
}

pub struct LiquidationEngine {
    risk_engine: Arc<RiskEngine>,
}

impl LiquidationEngine {
    pub fn new(risk_engine: Arc<RiskEngine>) -> Self {
        Self { risk_engine }
    }

    /// Scan all open positions and return IDs of those that should be liquidated.
    pub fn check_liquidations(&self, prices: &HashMap<String, Decimal>) -> Vec<Uuid> {
        let mut to_liquidate = Vec::new();

        for entry in self.risk_engine.positions.iter() {
            let position = entry.value();
            if position.status != PositionStatus::Open {
                continue;
            }

            let mark_price = match prices.get(&position.token_mint) {
                Some(p) => *p,
                None => continue,
            };

            let should_liquidate = match position.side {
                Side::Long => mark_price <= position.liquidation_price,
                Side::Short => mark_price >= position.liquidation_price,
            };

            if should_liquidate {
                to_liquidate.push(position.id);
            }
        }

        to_liquidate
    }

    /// Execute a liquidation using the 60/30/10 split via the risk engine's fee router.
    pub fn execute_liquidation(
        &self,
        position_id: Uuid,
        mark_price: Decimal,
    ) -> Result<LiquidationResult, LiquidationError> {
        let position = self
            .risk_engine
            .positions
            .get(&position_id)
            .ok_or(LiquidationError::PositionNotFound(position_id))?;

        if position.status != PositionStatus::Open {
            return Err(LiquidationError::NotLiquidatable);
        }

        let should_liquidate = match position.side {
            Side::Long => mark_price <= position.liquidation_price,
            Side::Short => mark_price >= position.liquidation_price,
        };

        if !should_liquidate {
            return Err(LiquidationError::NotLiquidatable);
        }

        let trader = position.trader.clone();
        let token_mint = position.token_mint.clone();
        let side = position.side;
        let size = position.size;
        let entry_price = position.entry_price;
        let margin = position.margin;
        drop(position);

        let pnl = match side {
            Side::Long => (mark_price - entry_price) * size,
            Side::Short => (entry_price - mark_price) * size,
        };

        let remaining_margin = (margin + pnl).max(Decimal::ZERO);
        let penalty = margin * dec!(0.025);
        let effective_penalty = penalty.min(remaining_margin);

        // force_close_position now handles the 60/30/10 split internally
        let (_, _, liquidator_reward) =
            self.risk_engine.force_close_position(position_id, mark_price)?;

        let vault_portion = effective_penalty * dec!(0.60);
        let protocol_portion = effective_penalty * dec!(0.10);

        Ok(LiquidationResult {
            position_id,
            trader,
            token_mint,
            side,
            size,
            entry_price,
            mark_price,
            penalty: effective_penalty,
            liquidator_reward,
            vault_portion,
            protocol_portion,
            remaining_margin,
        })
    }

    /// Check if auto-deleveraging is needed due to vault emergency.
    pub fn check_adl_needed(&self, token_mint: &str) -> bool {
        match self.risk_engine.vaults.get(token_mint) {
            Some(vault) => vault.health_tier() == VaultHealthTier::Emergency,
            None => false,
        }
    }

    /// Execute ADL: reduce winning positions by `reduction_bps` basis points.
    pub fn execute_adl(&self, token_mint: &str, reduction_bps: u16) -> Vec<Position> {
        self.risk_engine
            .reduce_positions_by_bps(token_mint, reduction_bps)
    }

    /// Check all vaults for emergency state and trigger ADL if needed.
    pub fn check_all_vaults_for_adl(&self) -> Vec<(String, Vec<Position>)> {
        let mut results = Vec::new();

        for entry in self.risk_engine.vaults.iter() {
            let vault = entry.value();
            if vault.health_tier() == VaultHealthTier::Emergency && vault.perps_config.enabled {
                let reduced = self.execute_adl(&vault.token_mint, 500); // 5% reduction
                if !reduced.is_empty() {
                    results.push((vault.token_mint.clone(), reduced));
                }
            }
        }

        results
    }
}
