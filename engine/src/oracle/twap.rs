use chrono::{DateTime, Utc};
use dashmap::DashMap;
use rust_decimal::Decimal;
use rust_decimal_macros::dec;
use std::collections::{HashMap, VecDeque};

#[derive(Debug, Clone)]
pub struct PricePoint {
    pub price: Decimal,
    pub volume: Decimal,
    pub timestamp: DateTime<Utc>,
}

pub struct TwapOracle {
    prices: DashMap<String, VecDeque<PricePoint>>,
    window_secs: i64,
}

impl TwapOracle {
    pub fn new(window_secs: i64) -> Self {
        Self {
            prices: DashMap::new(),
            window_secs,
        }
    }

    pub fn record_trade(&self, token_mint: &str, price: Decimal, volume: Decimal) {
        let now = Utc::now();
        let point = PricePoint {
            price,
            volume,
            timestamp: now,
        };

        let mut entry = self
            .prices
            .entry(token_mint.to_string())
            .or_insert_with(VecDeque::new);

        entry.push_back(point);

        let cutoff = now - chrono::Duration::seconds(self.window_secs);
        while entry.front().map_or(false, |p| p.timestamp < cutoff) {
            entry.pop_front();
        }
    }

    pub fn get_twap(&self, token_mint: &str) -> Option<Decimal> {
        let points = self.prices.get(token_mint)?;
        if points.is_empty() {
            return None;
        }
        if points.len() == 1 {
            return Some(points[0].price);
        }

        let now = Utc::now();
        let mut weighted_sum = Decimal::ZERO;
        let mut total_weight = Decimal::ZERO;

        for i in 0..points.len() {
            let duration_secs = if i + 1 < points.len() {
                (points[i + 1].timestamp - points[i].timestamp)
                    .num_milliseconds()
                    .max(1) as u64
            } else {
                (now - points[i].timestamp).num_milliseconds().max(1) as u64
            };

            let weight = Decimal::from(duration_secs);
            weighted_sum += points[i].price * weight;
            total_weight += weight;
        }

        if total_weight > Decimal::ZERO {
            Some(weighted_sum / total_weight)
        } else {
            points.back().map(|p| p.price)
        }
    }

    pub fn get_spot_price(&self, token_mint: &str) -> Option<Decimal> {
        self.prices
            .get(token_mint)
            .and_then(|points| points.back().map(|p| p.price))
    }

    /// Standard deviation of log returns over a window.
    pub fn get_volatility(&self, token_mint: &str, window_secs: i64) -> Option<Decimal> {
        let points = self.prices.get(token_mint)?;
        let cutoff = Utc::now() - chrono::Duration::seconds(window_secs);

        let filtered: Vec<&PricePoint> = points
            .iter()
            .filter(|p| p.timestamp >= cutoff)
            .collect();

        if filtered.len() < 2 {
            return None;
        }

        let mut returns = Vec::with_capacity(filtered.len() - 1);
        for i in 1..filtered.len() {
            if filtered[i - 1].price > Decimal::ZERO {
                let ret = (filtered[i].price - filtered[i - 1].price) / filtered[i - 1].price;
                returns.push(ret);
            }
        }

        if returns.is_empty() {
            return None;
        }

        let n = Decimal::from(returns.len() as u64);
        let mean: Decimal = returns.iter().copied().sum::<Decimal>() / n;

        let variance: Decimal = returns
            .iter()
            .map(|r| {
                let diff = *r - mean;
                diff * diff
            })
            .sum::<Decimal>()
            / n;

        Some(sqrt_decimal(variance))
    }

    /// Detect manipulation: checks if latest price deviates from TWAP by more than threshold.
    pub fn is_price_spike(&self, token_mint: &str, threshold_pct: Decimal) -> bool {
        let twap = match self.get_twap(token_mint) {
            Some(t) => t,
            None => return false,
        };
        let spot = match self.get_spot_price(token_mint) {
            Some(s) => s,
            None => return false,
        };

        if twap == Decimal::ZERO {
            return false;
        }

        let deviation = ((spot - twap) / twap).abs();
        deviation > threshold_pct / dec!(100)
    }

    pub fn get_all_prices(&self) -> HashMap<String, Decimal> {
        let mut map = HashMap::new();
        for entry in self.prices.iter() {
            if let Some(twap) = self.get_twap(entry.key()) {
                map.insert(entry.key().clone(), twap);
            }
        }
        map
    }
}

impl Default for TwapOracle {
    fn default() -> Self {
        Self::new(300)
    }
}

/// Newton's method square root for Decimal.
fn sqrt_decimal(val: Decimal) -> Decimal {
    if val <= Decimal::ZERO {
        return Decimal::ZERO;
    }
    if val == Decimal::ONE {
        return Decimal::ONE;
    }

    let mut guess = val / dec!(2);
    for _ in 0..20 {
        if guess <= Decimal::ZERO {
            return Decimal::ZERO;
        }
        let next = (guess + val / guess) / dec!(2);
        let diff = (next - guess).abs();
        guess = next;
        if diff < dec!(0.000000001) {
            break;
        }
    }
    guess
}
