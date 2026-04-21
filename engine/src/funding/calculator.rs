use chrono::Utc;
use dashmap::DashMap;
use rust_decimal::Decimal;
use rust_decimal_macros::dec;
use uuid::Uuid;

use crate::fees::router;
use crate::oracle::twap::TwapOracle;
use crate::risk::engine::RiskEngine;
use crate::types::{FundingRate, PositionStatus, Side};

#[derive(Debug, Clone)]
pub struct FundingPayment {
    pub position_id: Uuid,
    pub trader: String,
    pub token_mint: String,
    pub amount: Decimal,
    pub rate: Decimal,
    pub vault_tax: Decimal,
}

pub struct FundingCalculator {
    rates: DashMap<String, FundingRate>,
    pub interval_secs: i64,
    pub damping_factor: Decimal,
    pub max_rate: Decimal,
    pub min_rate: Decimal,
}

impl FundingCalculator {
    pub fn new() -> Self {
        Self {
            rates: DashMap::new(),
            interval_secs: 3600,
            damping_factor: dec!(0.01),
            max_rate: dec!(0.001),
            min_rate: dec!(-0.001),
        }
    }

    /// Compute funding rate from mark/index price divergence.
    pub fn compute_funding_rate(
        &self,
        token_mint: &str,
        mark_price: Decimal,
        index_price: Decimal,
    ) -> FundingRate {
        let raw_rate = if index_price > Decimal::ZERO {
            self.damping_factor * (mark_price - index_price) / index_price
        } else {
            Decimal::ZERO
        };

        let clamped = raw_rate.max(self.min_rate).min(self.max_rate);

        let rate = FundingRate {
            token_mint: token_mint.to_string(),
            rate: clamped,
            mark_price,
            index_price,
            timestamp: Utc::now(),
        };

        self.rates.insert(token_mint.to_string(), rate.clone());
        rate
    }

    /// Apply funding payments to all open positions with a 10% vault tax.
    pub fn apply_funding(
        &self,
        risk_engine: &RiskEngine,
        oracle: &TwapOracle,
    ) -> Vec<FundingPayment> {
        let mut payments = Vec::new();
        let now = Utc::now();

        let all_prices = oracle.get_all_prices();

        for price_entry in all_prices.iter() {
            let token_mint = price_entry.0;
            let twap_price = *price_entry.1;

            let spot_price = oracle.get_spot_price(token_mint).unwrap_or(twap_price);

            let funding_rate = self.compute_funding_rate(token_mint, spot_price, twap_price);

            let positions = risk_engine.get_all_positions_for_token(token_mint);

            for pos in positions {
                if pos.status != PositionStatus::Open {
                    continue;
                }

                let hours_elapsed = (now - pos.last_funding_at).num_seconds() as f64
                    / self.interval_secs as f64;
                if hours_elapsed < 0.9 {
                    continue;
                }

                let notional = pos.mark_price * pos.size;
                let payment_amount = notional * funding_rate.rate;

                // Positive rate: longs pay shorts. Negative rate: shorts pay longs.
                let signed_amount = match pos.side {
                    Side::Long => -payment_amount,
                    Side::Short => payment_amount,
                };

                // 10% vault tax on the absolute funding payment
                let vault_tax = router::compute_funding_vault_tax(payment_amount.abs());
                let net_amount = if signed_amount > Decimal::ZERO {
                    signed_amount - vault_tax
                } else {
                    signed_amount + vault_tax // less negative (smaller loss for payer, vault takes cut)
                };

                if let Some(mut position) = risk_engine.positions.get_mut(&pos.id) {
                    position.funding_accrued += net_amount;
                    position.last_funding_at = now;
                }

                if let Some(mut balance) = risk_engine.user_balances.get_mut(&pos.trader) {
                    balance.available += net_amount;
                }

                // Route vault tax to the vault
                risk_engine.add_funding_vault_tax(token_mint, vault_tax);

                payments.push(FundingPayment {
                    position_id: pos.id,
                    trader: pos.trader.clone(),
                    token_mint: token_mint.clone(),
                    amount: net_amount,
                    rate: funding_rate.rate,
                    vault_tax,
                });
            }
        }

        payments
    }

    pub fn get_current_rate(&self, token_mint: &str) -> Option<FundingRate> {
        self.rates.get(token_mint).map(|r| r.clone())
    }

    pub fn get_all_rates(&self) -> Vec<FundingRate> {
        self.rates.iter().map(|r| r.value().clone()).collect()
    }
}

impl Default for FundingCalculator {
    fn default() -> Self {
        Self::new()
    }
}
