use chrono::Utc;
use dashmap::DashMap;
use rust_decimal::Decimal;
use rust_decimal_macros::dec;
use std::collections::HashMap;
use uuid::Uuid;

use crate::fees::buyback::BuybackEngine;
use crate::fees::router;
use crate::types::{
    FeeDistribution, FeePreference, Order, PerpsConfig, Position, PositionStatus, Side,
    TradeContext, UserBalance, VaultHealthTier, VaultState,
};

use super::vault::RiskVault;

#[derive(Debug, thiserror::Error)]
pub enum RiskError {
    #[error("insufficient margin: need {needed}, available {available}")]
    InsufficientMargin { needed: Decimal, available: Decimal },
    #[error("leverage {requested} exceeds max {max} for mint {mint}")]
    ExcessiveLeverage {
        requested: u32,
        max: u32,
        mint: String,
    },
    #[error("vault not found for mint {0}")]
    VaultNotFound(String),
    #[error("position not found: {0}")]
    PositionNotFound(Uuid),
    #[error("user not found: {0}")]
    UserNotFound(String),
    #[error("insufficient balance for withdrawal")]
    InsufficientBalance,
    #[error("position already closed")]
    PositionClosed,
    #[error("open interest limit exceeded for {0}")]
    OILimitExceeded(String),
    #[error("cooldown active for trader on {0}")]
    CooldownActive(String),
    #[error("perps not enabled for {0}")]
    PerpsNotEnabled(String),
    #[error("invalid fee preference: must sum to 10000")]
    InvalidFeePreference,
    #[error("vault in emergency state for {0}")]
    VaultEmergency(String),
}

pub struct RiskEngine {
    pub vaults: DashMap<String, RiskVault>,
    pub positions: DashMap<Uuid, Position>,
    pub user_balances: DashMap<String, UserBalance>,
    pub user_fee_preferences: DashMap<String, FeePreference>,
}

impl RiskEngine {
    pub fn new() -> Self {
        Self {
            vaults: DashMap::new(),
            positions: DashMap::new(),
            user_balances: DashMap::new(),
            user_fee_preferences: DashMap::new(),
        }
    }

    // ── Vault Management ──────────────────────────────────────────────

    pub fn create_vault(
        &self,
        token_mint: &str,
        dev_deposit: Decimal,
        perps_config: PerpsConfig,
    ) {
        self.vaults.insert(
            token_mint.to_string(),
            RiskVault::new(token_mint.to_string(), dev_deposit, perps_config),
        );
    }

    pub fn get_vault(&self, token_mint: &str) -> Option<VaultState> {
        self.vaults.get(token_mint).map(|v| {
            let total_oi = v.current_long_oi + v.current_short_oi;
            let utilization = if v.max_oi > Decimal::ZERO {
                total_oi / v.max_oi
            } else {
                Decimal::ZERO
            };
            VaultState {
                token_mint: v.token_mint.clone(),
                balance: v.balance,
                max_open_interest: v.max_oi,
                current_long_oi: v.current_long_oi,
                current_short_oi: v.current_short_oi,
                max_leverage: v.dynamic_max_leverage(),
                utilization,
                health_tier: v.health_tier(),
                initial_deposit: v.initial_deposit,
                fee_accumulated: v.fee_accumulated,
                liquidation_accumulated: v.liquidation_accumulated,
                perps_enabled: v.perps_config.enabled,
                created_at: v.created_at,
                solvency_ratio: v.solvency_ratio(),
            }
        })
    }

    /// Enable perps on an existing token (dev calls this after launch).
    pub fn enable_perps(
        &self,
        token_mint: &str,
        initial_deposit: Decimal,
        creator_fee_recipient: String,
    ) -> Result<VaultState, RiskError> {
        let config = PerpsConfig {
            enabled: true,
            initial_vault_deposit: initial_deposit,
            creator_fee_recipient,
        };

        self.vaults.insert(
            token_mint.to_string(),
            RiskVault::new(token_mint.to_string(), initial_deposit, config),
        );

        self.get_vault(token_mint)
            .ok_or_else(|| RiskError::VaultNotFound(token_mint.to_string()))
    }

    /// Check if perps are enabled for a token.
    pub fn is_perps_enabled(&self, token_mint: &str) -> bool {
        self.vaults
            .get(token_mint)
            .map(|v| v.perps_config.enabled)
            .unwrap_or(false)
    }

    // ── Fee Preferences ───────────────────────────────────────────────

    pub fn set_fee_preference(
        &self,
        trader: &str,
        pref: FeePreference,
    ) -> Result<(), RiskError> {
        if !pref.is_valid() {
            return Err(RiskError::InvalidFeePreference);
        }
        self.user_fee_preferences
            .insert(trader.to_string(), pref);
        Ok(())
    }

    pub fn get_fee_preference(&self, trader: &str) -> FeePreference {
        self.user_fee_preferences
            .get(trader)
            .map(|p| p.clone())
            .unwrap_or_default()
    }

    // ── Fee Distribution ──────────────────────────────────────────────

    /// Process fees from a spot trade. Routes to vault, buyback, cashback, creator, protocol.
    pub fn distribute_spot_fees(
        &self,
        token_mint: &str,
        trader: &str,
        total_fee: Decimal,
        buyback_engine: &BuybackEngine,
    ) -> FeeDistribution {
        let pref = self.get_fee_preference(trader);
        let perps_enabled = self.is_perps_enabled(token_mint);
        let dist = router::compute_spot_fee_split(token_mint, total_fee, &pref, perps_enabled);

        // Route vault portion
        if dist.vault_amount > Decimal::ZERO {
            if let Some(mut vault) = self.vaults.get_mut(token_mint) {
                vault.add_fees(dist.vault_amount);
            }
        }

        // Route buyback portion
        if dist.buyback_amount > Decimal::ZERO {
            buyback_engine.enqueue(token_mint, dist.buyback_amount);
        }

        // Cashback: return to trader's balance
        if dist.cashback_amount > Decimal::ZERO {
            if let Some(mut balance) = self.user_balances.get_mut(trader) {
                balance.available += dist.cashback_amount;
            }
        }

        // Creator rewards: accumulate in vault record
        if dist.creator_reward_amount > Decimal::ZERO {
            if let Some(mut vault) = self.vaults.get_mut(token_mint) {
                vault.add_creator_rewards(dist.creator_reward_amount);
            }
        }

        // Protocol fees
        if dist.protocol_amount > Decimal::ZERO {
            if let Some(mut vault) = self.vaults.get_mut(token_mint) {
                vault.add_protocol_fees(dist.protocol_amount);
            }
        }

        dist
    }

    /// Process fees from a perp trade. Routes to buyback, vault, protocol.
    pub fn distribute_perp_fees(
        &self,
        token_mint: &str,
        total_fee: Decimal,
        buyback_engine: &BuybackEngine,
    ) -> FeeDistribution {
        let dist = router::compute_perp_fee_split(token_mint, total_fee);

        if dist.vault_amount > Decimal::ZERO {
            if let Some(mut vault) = self.vaults.get_mut(token_mint) {
                vault.add_fees(dist.vault_amount);
            }
        }

        if dist.buyback_amount > Decimal::ZERO {
            buyback_engine.enqueue(token_mint, dist.buyback_amount);
        }

        if dist.protocol_amount > Decimal::ZERO {
            if let Some(mut vault) = self.vaults.get_mut(token_mint) {
                vault.add_protocol_fees(dist.protocol_amount);
            }
        }

        dist
    }

    /// Process liquidation penalty. Routes 60% vault / 30% liquidator / 10% protocol.
    pub fn distribute_liquidation_penalty(
        &self,
        token_mint: &str,
        penalty: Decimal,
    ) -> (Decimal, Decimal, Decimal) {
        let (vault_amount, liquidator_reward, protocol_amount) =
            router::compute_liquidation_split(penalty);

        if let Some(mut vault) = self.vaults.get_mut(token_mint) {
            vault.add_liquidation_penalty(vault_amount);
            vault.add_protocol_fees(protocol_amount);
        }

        (vault_amount, liquidator_reward, protocol_amount)
    }

    /// Add funding vault tax.
    pub fn add_funding_vault_tax(&self, token_mint: &str, tax: Decimal) {
        if let Some(mut vault) = self.vaults.get_mut(token_mint) {
            vault.add_fees(tax);
        }
    }

    // ── Order Validation ──────────────────────────────────────────────

    pub fn validate_order(&self, order: &Order) -> Result<(), RiskError> {
        let vault = self
            .vaults
            .get(&order.token_mint)
            .ok_or_else(|| RiskError::VaultNotFound(order.token_mint.clone()))?;

        // Check perps are enabled for perp orders (leverage > 1)
        if order.leverage > 1 && !vault.perps_config.enabled {
            return Err(RiskError::PerpsNotEnabled(order.token_mint.clone()));
        }

        // Check vault health
        if vault.health_tier() == VaultHealthTier::Emergency && order.leverage > 1 {
            return Err(RiskError::VaultEmergency(order.token_mint.clone()));
        }

        // Dynamic leverage check
        let max_lev = vault.dynamic_max_leverage();
        if order.leverage > max_lev {
            return Err(RiskError::ExcessiveLeverage {
                requested: order.leverage,
                max: max_lev,
                mint: order.token_mint.clone(),
            });
        }

        // Cooldown check
        if !vault.check_cooldown(&order.trader) {
            return Err(RiskError::CooldownActive(order.token_mint.clone()));
        }

        let notional = order.price * order.size;
        let required_margin = notional / Decimal::from(order.leverage);

        let balance = self
            .user_balances
            .get(&order.trader)
            .ok_or_else(|| RiskError::UserNotFound(order.trader.clone()))?;

        if balance.available < required_margin {
            return Err(RiskError::InsufficientMargin {
                needed: required_margin,
                available: balance.available,
            });
        }

        if !vault.can_open_position(order.side, notional) {
            return Err(RiskError::OILimitExceeded(order.token_mint.clone()));
        }

        Ok(())
    }

    // ── Position Management ───────────────────────────────────────────

    pub fn open_position(
        &self,
        trader: &str,
        token_mint: &str,
        side: Side,
        size: Decimal,
        entry_price: Decimal,
        leverage: u32,
    ) -> Result<Position, RiskError> {
        let mut vault = self
            .vaults
            .get_mut(token_mint)
            .ok_or_else(|| RiskError::VaultNotFound(token_mint.to_string()))?;

        let notional = entry_price * size;
        let margin = notional / Decimal::from(leverage);

        if !vault.can_open_position(side, notional) {
            return Err(RiskError::OILimitExceeded(token_mint.to_string()));
        }

        let mut balance = self
            .user_balances
            .get_mut(trader)
            .ok_or_else(|| RiskError::UserNotFound(trader.to_string()))?;

        if balance.available < margin {
            return Err(RiskError::InsufficientMargin {
                needed: margin,
                available: balance.available,
            });
        }

        balance.available -= margin;
        balance.locked_margin += margin;

        vault.update_oi(side, notional, true);
        vault.set_cooldown(trader);

        let liq_price =
            Self::compute_liquidation_price(entry_price, leverage, side, vault.maintenance_rate);

        let now = Utc::now();
        let position = Position {
            id: Uuid::new_v4(),
            trader: trader.to_string(),
            token_mint: token_mint.to_string(),
            side,
            size,
            entry_price,
            mark_price: entry_price,
            margin,
            leverage,
            liquidation_price: liq_price,
            unrealized_pnl: Decimal::ZERO,
            realized_pnl: Decimal::ZERO,
            funding_accrued: Decimal::ZERO,
            status: PositionStatus::Open,
            opened_at: now,
            last_funding_at: now,
        };

        self.positions.insert(position.id, position.clone());
        Ok(position)
    }

    pub fn close_position(
        &self,
        position_id: Uuid,
        exit_price: Decimal,
    ) -> Result<(Position, Decimal), RiskError> {
        let mut position = self
            .positions
            .get_mut(&position_id)
            .ok_or(RiskError::PositionNotFound(position_id))?;

        if position.status != PositionStatus::Open {
            return Err(RiskError::PositionClosed);
        }

        let notional = position.entry_price * position.size;
        let pnl = match position.side {
            Side::Long => (exit_price - position.entry_price) * position.size,
            Side::Short => (position.entry_price - exit_price) * position.size,
        };

        position.realized_pnl += pnl;
        position.unrealized_pnl = Decimal::ZERO;
        position.mark_price = exit_price;
        position.status = PositionStatus::Closed;

        if let Some(mut balance) = self.user_balances.get_mut(&position.trader) {
            balance.locked_margin -= position.margin;
            let return_amount = position.margin + pnl;
            balance.available += return_amount.max(Decimal::ZERO);
            balance.total_pnl += pnl;
        }

        if let Some(mut vault) = self.vaults.get_mut(&position.token_mint) {
            vault.update_oi(position.side, notional, false);
            // Vault is counterparty: if trader wins, vault pays; if trader loses, vault gains
            if pnl > Decimal::ZERO {
                vault.pay_trader_pnl(pnl);
            } else {
                vault.add_fees(pnl.abs());
            }
            vault.set_cooldown(&position.trader);
        }

        let closed = position.clone();
        Ok((closed, pnl))
    }

    pub fn update_mark_prices(&self, prices: &HashMap<String, Decimal>) {
        for mut entry in self.positions.iter_mut() {
            let position = entry.value_mut();
            if position.status != PositionStatus::Open {
                continue;
            }
            if let Some(&mark_price) = prices.get(&position.token_mint) {
                position.mark_price = mark_price;
                position.unrealized_pnl = match position.side {
                    Side::Long => (mark_price - position.entry_price) * position.size,
                    Side::Short => (position.entry_price - mark_price) * position.size,
                };

                if let Some(mut balance) = self.user_balances.get_mut(&position.trader) {
                    let total_upnl: Decimal = self
                        .positions
                        .iter()
                        .filter(|p| {
                            p.trader == position.trader && p.status == PositionStatus::Open
                        })
                        .map(|p| p.unrealized_pnl)
                        .sum();
                    balance.unrealized_pnl = total_upnl;
                }
            }
        }
    }

    pub fn get_positions(&self, trader: &str) -> Vec<Position> {
        self.positions
            .iter()
            .filter(|entry| entry.value().trader == trader)
            .map(|entry| entry.value().clone())
            .collect()
    }

    pub fn get_all_positions_for_token(&self, token_mint: &str) -> Vec<Position> {
        self.positions
            .iter()
            .filter(|entry| {
                entry.value().token_mint == token_mint
                    && entry.value().status == PositionStatus::Open
            })
            .map(|entry| entry.value().clone())
            .collect()
    }

    pub fn deposit(&self, trader: &str, amount: Decimal) -> Result<UserBalance, RiskError> {
        let mut balance = self
            .user_balances
            .entry(trader.to_string())
            .or_insert_with(|| UserBalance {
                pubkey: trader.to_string(),
                deposited: Decimal::ZERO,
                available: Decimal::ZERO,
                locked_margin: Decimal::ZERO,
                unrealized_pnl: Decimal::ZERO,
                total_pnl: Decimal::ZERO,
                points: 0,
            });

        balance.deposited += amount;
        balance.available += amount;
        Ok(balance.clone())
    }

    pub fn withdraw(&self, trader: &str, amount: Decimal) -> Result<UserBalance, RiskError> {
        let mut balance = self
            .user_balances
            .get_mut(trader)
            .ok_or_else(|| RiskError::UserNotFound(trader.to_string()))?;

        if balance.available < amount {
            return Err(RiskError::InsufficientBalance);
        }

        balance.deposited -= amount;
        balance.available -= amount;
        Ok(balance.clone())
    }

    pub fn get_balance(&self, trader: &str) -> Option<UserBalance> {
        self.user_balances.get(trader).map(|b| b.clone())
    }

    pub fn compute_liquidation_price(
        entry_price: Decimal,
        leverage: u32,
        side: Side,
        maintenance_rate: Decimal,
    ) -> Decimal {
        let lev = Decimal::from(leverage);
        match side {
            Side::Long => entry_price * (Decimal::ONE - Decimal::ONE / lev + maintenance_rate),
            Side::Short => entry_price * (Decimal::ONE + Decimal::ONE / lev - maintenance_rate),
        }
    }

    /// Used by the liquidation engine to force-close positions.
    /// Updated to use the new 60/30/10 liquidation split.
    pub fn force_close_position(
        &self,
        position_id: Uuid,
        mark_price: Decimal,
    ) -> Result<(Position, Decimal, Decimal), RiskError> {
        let mut position = self
            .positions
            .get_mut(&position_id)
            .ok_or(RiskError::PositionNotFound(position_id))?;

        if position.status != PositionStatus::Open {
            return Err(RiskError::PositionClosed);
        }

        let notional = position.entry_price * position.size;
        let pnl = match position.side {
            Side::Long => (mark_price - position.entry_price) * position.size,
            Side::Short => (position.entry_price - mark_price) * position.size,
        };

        position.realized_pnl += pnl;
        position.unrealized_pnl = Decimal::ZERO;
        position.mark_price = mark_price;
        position.status = PositionStatus::Liquidated;

        let penalty = position.margin * dec!(0.025);
        let remaining_margin = (position.margin + pnl).max(Decimal::ZERO);

        // Use new split: 60% vault, 30% liquidator, 10% protocol
        let effective_penalty = penalty.min(remaining_margin);
        let (vault_amount, liquidator_reward, _protocol_amount) =
            self.distribute_liquidation_penalty(&position.token_mint, effective_penalty);

        if let Some(mut balance) = self.user_balances.get_mut(&position.trader) {
            balance.locked_margin -= position.margin;
            let return_amount = (remaining_margin - effective_penalty).max(Decimal::ZERO);
            balance.available += return_amount;
            balance.total_pnl += pnl;
        }

        if let Some(mut vault) = self.vaults.get_mut(&position.token_mint) {
            vault.update_oi(position.side, notional, false);
        }

        let closed = position.clone();
        Ok((closed, pnl, liquidator_reward))
    }

    /// Reduce all winning positions in a token by a given bps fraction (ADL).
    pub fn reduce_positions_by_bps(
        &self,
        token_mint: &str,
        reduction_bps: u16,
    ) -> Vec<Position> {
        let reduction_pct = Decimal::from(reduction_bps) / dec!(10000);
        let mut reduced = Vec::new();

        for mut entry in self.positions.iter_mut() {
            let position = entry.value_mut();
            if position.token_mint != token_mint || position.status != PositionStatus::Open {
                continue;
            }
            if position.unrealized_pnl <= Decimal::ZERO {
                continue;
            }

            let size_reduction = position.size * reduction_pct;
            let margin_reduction = position.margin * reduction_pct;
            let realized = position.unrealized_pnl * reduction_pct;

            position.size -= size_reduction;
            position.margin -= margin_reduction;
            position.realized_pnl += realized;
            position.unrealized_pnl -= realized;

            if let Some(mut balance) = self.user_balances.get_mut(&position.trader) {
                balance.locked_margin -= margin_reduction;
                balance.available += margin_reduction + realized;
                balance.total_pnl += realized;
            }

            if let Some(mut vault) = self.vaults.get_mut(token_mint) {
                let notional_reduction = position.entry_price * size_reduction;
                vault.update_oi(position.side, notional_reduction, false);
            }

            reduced.push(position.clone());
        }

        reduced
    }

    /// Get vault health tiers for all vaults (used by monitoring loop).
    pub fn get_all_vault_health(&self) -> Vec<(String, VaultHealthTier, Decimal, Decimal)> {
        self.vaults
            .iter()
            .filter(|v| v.perps_config.enabled)
            .map(|v| {
                (
                    v.token_mint.clone(),
                    v.health_tier(),
                    v.solvency_ratio(),
                    v.balance,
                )
            })
            .collect()
    }
}

impl Default for RiskEngine {
    fn default() -> Self {
        Self::new()
    }
}
