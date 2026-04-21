use rust_decimal::Decimal;
use rust_decimal_macros::dec;

use crate::types::{FeeDistribution, FeePreference, TradeContext};

/// Spot fee: 1% of notional, split 40% vault / 30% user choice / 20% protocol / 10% reserve.
/// When perps are NOT enabled, the 40% vault share goes to buyback instead.
pub fn compute_spot_fee_split(
    token_mint: &str,
    total_fee: Decimal,
    user_pref: &FeePreference,
    perps_enabled: bool,
) -> FeeDistribution {
    let vault_amount = if perps_enabled {
        total_fee * dec!(0.40)
    } else {
        Decimal::ZERO
    };

    let user_slice = total_fee * dec!(0.30);
    let protocol_amount = total_fee * dec!(0.20);
    let reserve_amount = total_fee * dec!(0.10);

    let extra_buyback = if !perps_enabled {
        total_fee * dec!(0.40)
    } else {
        Decimal::ZERO
    };

    let pref_total = Decimal::from(
        user_pref.cashback_bps as u32
            + user_pref.buyback_bps as u32
            + user_pref.creator_reward_bps as u32,
    );
    let pref_divisor = if pref_total > Decimal::ZERO {
        pref_total
    } else {
        dec!(10000)
    };

    let cashback_amount = user_slice * Decimal::from(user_pref.cashback_bps) / pref_divisor;
    let buyback_from_pref = user_slice * Decimal::from(user_pref.buyback_bps) / pref_divisor;
    let creator_reward_amount =
        user_slice * Decimal::from(user_pref.creator_reward_bps) / pref_divisor;
    let buyback_amount = buyback_from_pref + extra_buyback;

    FeeDistribution {
        token_mint: token_mint.to_string(),
        total_fee,
        vault_amount,
        buyback_amount,
        cashback_amount,
        creator_reward_amount,
        protocol_amount,
        reserve_amount,
        context: TradeContext::Spot,
    }
}

/// Perp fee: 50% auto-buyback / 30% vault / 20% protocol.
pub fn compute_perp_fee_split(token_mint: &str, total_fee: Decimal) -> FeeDistribution {
    let buyback_amount = total_fee * dec!(0.50);
    let vault_amount = total_fee * dec!(0.30);
    let protocol_amount = total_fee * dec!(0.20);

    FeeDistribution {
        token_mint: token_mint.to_string(),
        total_fee,
        vault_amount,
        buyback_amount,
        cashback_amount: Decimal::ZERO,
        creator_reward_amount: Decimal::ZERO,
        protocol_amount,
        reserve_amount: Decimal::ZERO,
        context: TradeContext::Perp,
    }
}

/// Liquidation penalty: 60% vault / 30% liquidator / 10% protocol.
/// Returns (vault, liquidator_reward, protocol).
pub fn compute_liquidation_split(penalty: Decimal) -> (Decimal, Decimal, Decimal) {
    let vault = penalty * dec!(0.60);
    let liquidator = penalty * dec!(0.30);
    let protocol = penalty * dec!(0.10);
    (vault, liquidator, protocol)
}

/// Funding vault tax: 10% of absolute funding payment goes to vault.
pub fn compute_funding_vault_tax(payment_abs: Decimal) -> Decimal {
    payment_abs * dec!(0.10)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn spot_fee_split_with_perps_sums_correctly() {
        let fee = dec!(1.0);
        let pref = FeePreference::default();
        let dist = compute_spot_fee_split("TEST", fee, &pref, true);

        let total_distributed = dist.vault_amount
            + dist.buyback_amount
            + dist.cashback_amount
            + dist.creator_reward_amount
            + dist.protocol_amount
            + dist.reserve_amount;

        let diff = (total_distributed - fee).abs();
        assert!(diff < dec!(0.01), "fee split mismatch: {total_distributed}");
    }

    #[test]
    fn perp_fee_split_sums_correctly() {
        let fee = dec!(1.0);
        let dist = compute_perp_fee_split("TEST", fee);

        let total = dist.vault_amount + dist.buyback_amount + dist.protocol_amount;
        assert_eq!(total, fee);
    }

    #[test]
    fn liquidation_split_sums_correctly() {
        let penalty = dec!(100);
        let (v, l, p) = compute_liquidation_split(penalty);
        assert_eq!(v + l + p, penalty);
        assert_eq!(v, dec!(60));
        assert_eq!(l, dec!(30));
        assert_eq!(p, dec!(10));
    }
}
