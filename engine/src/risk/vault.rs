use chrono::{DateTime, Utc};
use rust_decimal::Decimal;
use rust_decimal_macros::dec;
use std::collections::HashMap;
use std::time::Instant;

use crate::types::{PerpsConfig, Side, VaultHealthTier};

#[derive(Debug, Clone)]
pub struct RiskVault {
    pub token_mint: String,
    pub balance: Decimal,
    pub initial_deposit: Decimal,
    pub fee_accumulated: Decimal,
    pub liquidation_accumulated: Decimal,
    pub max_oi: Decimal,
    pub current_long_oi: Decimal,
    pub current_short_oi: Decimal,
    pub max_leverage: u32,
    pub maintenance_rate: Decimal,
    pub utilization_cap: Decimal,
    pub perps_config: PerpsConfig,
    pub created_at: DateTime<Utc>,
    /// Protocol revenue accumulated from this vault
    pub protocol_fees: Decimal,
    /// Creator rewards accumulated
    pub creator_rewards: Decimal,
    /// Tracks (trader, token_mint) -> last position action for cooldown enforcement
    pub cooldowns: HashMap<String, Instant>,
}

impl RiskVault {
    pub fn new(token_mint: String, dev_deposit: Decimal, perps_config: PerpsConfig) -> Self {
        let balance = dev_deposit;
        let oi_mult = dec!(3); // starts at 3x, grows with age
        let max_oi = balance * oi_mult;

        Self {
            token_mint,
            balance,
            initial_deposit: dev_deposit,
            fee_accumulated: Decimal::ZERO,
            liquidation_accumulated: Decimal::ZERO,
            max_oi,
            current_long_oi: Decimal::ZERO,
            current_short_oi: Decimal::ZERO,
            max_leverage: 2, // always starts at 2x
            maintenance_rate: dec!(0.05),
            utilization_cap: dec!(0.85),
            perps_config,
            created_at: Utc::now(),
            protocol_fees: Decimal::ZERO,
            creator_rewards: Decimal::ZERO,
            cooldowns: HashMap::new(),
        }
    }

    // ── Health Tiers ──────────────────────────────────────────────────

    pub fn health_tier(&self) -> VaultHealthTier {
        let ratio = self.solvency_ratio();
        if ratio >= dec!(0.50) {
            VaultHealthTier::Healthy
        } else if ratio >= dec!(0.20) {
            VaultHealthTier::Caution
        } else if ratio >= dec!(0.10) {
            VaultHealthTier::Critical
        } else {
            VaultHealthTier::Emergency
        }
    }

    pub fn solvency_ratio(&self) -> Decimal {
        let total_oi = self.current_long_oi + self.current_short_oi;
        if total_oi > Decimal::ZERO {
            self.balance / total_oi
        } else {
            dec!(999)
        }
    }

    pub fn is_healthy(&self) -> bool {
        self.solvency_ratio() >= dec!(0.1)
    }

    // ── Dynamic Leverage ──────────────────────────────────────────────

    /// Leverage grows with vault age and balance growth.
    /// Formula: min(10, floor(2 + sqrt(age_days) * (balance / initial_deposit)))
    /// Then clamped by health tier.
    pub fn dynamic_max_leverage(&self) -> u32 {
        let age_days = (Utc::now() - self.created_at).num_hours() as f64 / 24.0;
        let age_factor = age_days.sqrt();

        let growth = if self.initial_deposit > Decimal::ZERO {
            self.balance / self.initial_deposit
        } else {
            dec!(1)
        };

        let growth_f64 = growth.to_string().parse::<f64>().unwrap_or(1.0);
        let raw = 2.0 + age_factor * growth_f64;
        let base_leverage = (raw.floor() as u32).max(2).min(10);

        // Clamp by health tier
        match self.health_tier() {
            VaultHealthTier::Healthy => base_leverage,
            VaultHealthTier::Caution => (base_leverage / 2).max(2),
            VaultHealthTier::Critical => 2,
            VaultHealthTier::Emergency => 0, // no new positions
        }
    }

    // ── OI Multiplier ─────────────────────────────────────────────────

    /// OI multiplier grows from 3x to 5x based on vault age (days).
    fn oi_multiplier(&self) -> Decimal {
        let age_days = (Utc::now() - self.created_at).num_hours() as f64 / 24.0;
        let mult = 3.0 + (age_days / 30.0).min(1.0) * 2.0; // 3x → 5x over 30 days
        Decimal::try_from(mult).unwrap_or(dec!(3))
    }

    /// Recompute max OI from current balance and age-based multiplier.
    pub fn recompute_max_oi(&mut self) {
        self.max_oi = self.balance * self.oi_multiplier();
        self.max_leverage = self.dynamic_max_leverage();
    }

    // ── Fee Accumulation ──────────────────────────────────────────────

    pub fn add_fees(&mut self, amount: Decimal) {
        self.fee_accumulated += amount;
        self.balance += amount;
        self.recompute_max_oi();
    }

    pub fn add_liquidation_penalty(&mut self, amount: Decimal) {
        self.liquidation_accumulated += amount;
        self.balance += amount;
        self.recompute_max_oi();
    }

    pub fn add_protocol_fees(&mut self, amount: Decimal) {
        self.protocol_fees += amount;
    }

    pub fn add_creator_rewards(&mut self, amount: Decimal) {
        self.creator_rewards += amount;
    }

    /// Deduct from vault when traders win (vault is counterparty).
    pub fn pay_trader_pnl(&mut self, amount: Decimal) {
        self.balance = (self.balance - amount).max(Decimal::ZERO);
        self.recompute_max_oi();
    }

    // ── Position Validation ───────────────────────────────────────────

    pub fn can_open_position(&self, side: Side, notional: Decimal) -> bool {
        // Emergency: no new positions at all
        if self.health_tier() == VaultHealthTier::Emergency {
            return false;
        }

        let total_oi = self.current_long_oi + self.current_short_oi + notional;
        if total_oi > self.max_oi {
            return false;
        }

        let utilization = if self.max_oi > Decimal::ZERO {
            total_oi / self.max_oi
        } else {
            Decimal::ONE
        };
        if utilization > self.utilization_cap {
            return false;
        }

        // Single-side cap: 65% of max OI
        let side_oi = match side {
            Side::Long => self.current_long_oi + notional,
            Side::Short => self.current_short_oi + notional,
        };
        let imbalance_cap = self.max_oi * dec!(0.65);
        if side_oi > imbalance_cap {
            return false;
        }

        // Single position cap: 10% of vault balance
        if notional > self.balance * dec!(0.10) {
            return false;
        }

        // Critical tier: block new positions on the heavy side
        if self.health_tier() == VaultHealthTier::Critical {
            let heavy_side = if self.current_long_oi >= self.current_short_oi {
                Side::Long
            } else {
                Side::Short
            };
            if side == heavy_side {
                return false;
            }
        }

        true
    }

    // ── Cooldown ──────────────────────────────────────────────────────

    /// Check if a trader has a cooldown active for this vault (30 second cooldown).
    pub fn check_cooldown(&self, trader: &str) -> bool {
        if let Some(last) = self.cooldowns.get(trader) {
            last.elapsed().as_secs() >= 30
        } else {
            true
        }
    }

    pub fn set_cooldown(&mut self, trader: &str) {
        self.cooldowns.insert(trader.to_string(), Instant::now());
    }

    // ── OI Management ─────────────────────────────────────────────────

    pub fn update_oi(&mut self, side: Side, delta: Decimal, is_increase: bool) {
        match (side, is_increase) {
            (Side::Long, true) => self.current_long_oi += delta,
            (Side::Long, false) => {
                self.current_long_oi = (self.current_long_oi - delta).max(Decimal::ZERO);
            }
            (Side::Short, true) => self.current_short_oi += delta,
            (Side::Short, false) => {
                self.current_short_oi = (self.current_short_oi - delta).max(Decimal::ZERO);
            }
        }
    }

    /// Legacy compatibility — dynamic leverage based on volatility.
    pub fn compute_max_leverage(&self, _volatility_30d: Decimal) -> u32 {
        self.dynamic_max_leverage()
    }
}
