use chrono::{DateTime, Utc};
use dashmap::DashMap;
use rust_decimal::Decimal;
use rust_decimal_macros::dec;
use uuid::Uuid;

use crate::types::BuybackEvent;

/// Per-token queue that accumulates SOL designated for buyback.
/// Executes TWAP buys every interval to avoid price manipulation.
#[derive(Debug)]
struct TokenBuybackQueue {
    pending_sol: Decimal,
    total_sol_spent: Decimal,
    total_tokens_burned: Decimal,
    last_execution: Option<DateTime<Utc>>,
    history: Vec<BuybackEvent>,
}

impl TokenBuybackQueue {
    fn new() -> Self {
        Self {
            pending_sol: Decimal::ZERO,
            total_sol_spent: Decimal::ZERO,
            total_tokens_burned: Decimal::ZERO,
            last_execution: None,
            history: Vec::new(),
        }
    }
}

pub struct BuybackEngine {
    queues: DashMap<String, TokenBuybackQueue>,
    /// Minimum SOL to accumulate before executing a buyback
    pub min_buyback_amount: Decimal,
    /// Seconds between buyback executions per token
    pub interval_secs: i64,
}

impl BuybackEngine {
    pub fn new() -> Self {
        Self {
            queues: DashMap::new(),
            min_buyback_amount: dec!(0.01),
            interval_secs: 600, // 10 minutes
        }
    }

    /// Add SOL to a token's buyback queue (called by fee router).
    pub fn enqueue(&self, token_mint: &str, sol_amount: Decimal) {
        if sol_amount <= Decimal::ZERO {
            return;
        }
        let mut entry = self
            .queues
            .entry(token_mint.to_string())
            .or_insert_with(TokenBuybackQueue::new);
        entry.pending_sol += sol_amount;
    }

    /// Check which tokens have pending buybacks ready to execute.
    pub fn get_ready_tokens(&self) -> Vec<(String, Decimal)> {
        let now = Utc::now();
        let mut ready = Vec::new();

        for entry in self.queues.iter() {
            let q = entry.value();
            if q.pending_sol < self.min_buyback_amount {
                continue;
            }

            let should_execute = match q.last_execution {
                Some(last) => (now - last).num_seconds() >= self.interval_secs,
                None => true,
            };

            if should_execute {
                ready.push((entry.key().clone(), q.pending_sol));
            }
        }

        ready
    }

    /// Execute a buyback for a token. In production this would submit a swap
    /// through the AMM. Here we simulate the execution and record the event.
    /// `current_price` is the current AMM price used to estimate tokens bought.
    pub fn execute_buyback(
        &self,
        token_mint: &str,
        current_price: Decimal,
    ) -> Option<BuybackEvent> {
        let mut entry = self.queues.get_mut(token_mint)?;
        let q = entry.value_mut();

        if q.pending_sol < self.min_buyback_amount || current_price <= Decimal::ZERO {
            return None;
        }

        let sol_to_spend = q.pending_sol;
        let tokens_bought = sol_to_spend / current_price;
        let tokens_burned = tokens_bought; // all bought tokens are burned

        let event = BuybackEvent {
            id: Uuid::new_v4(),
            token_mint: token_mint.to_string(),
            sol_spent: sol_to_spend,
            tokens_bought,
            tokens_burned,
            execution_price: current_price,
            timestamp: Utc::now(),
        };

        q.pending_sol = Decimal::ZERO;
        q.total_sol_spent += sol_to_spend;
        q.total_tokens_burned += tokens_burned;
        q.last_execution = Some(Utc::now());
        q.history.push(event.clone());

        // Cap history to last 100 entries
        if q.history.len() > 100 {
            q.history.drain(..q.history.len() - 100);
        }

        Some(event)
    }

    /// Get the current state of a token's buyback queue.
    pub fn get_queue_state(
        &self,
        token_mint: &str,
    ) -> Option<crate::types::BuybackQueueState> {
        self.queues.get(token_mint).map(|entry| {
            let q = entry.value();
            crate::types::BuybackQueueState {
                token_mint: token_mint.to_string(),
                pending_sol: q.pending_sol,
                total_sol_spent: q.total_sol_spent,
                total_tokens_burned: q.total_tokens_burned,
                last_execution: q.last_execution,
            }
        })
    }

    /// Get buyback history for a token.
    pub fn get_history(&self, token_mint: &str) -> Vec<BuybackEvent> {
        self.queues
            .get(token_mint)
            .map(|entry| entry.value().history.clone())
            .unwrap_or_default()
    }

    /// Get all tokens with pending buybacks.
    pub fn get_all_pending(&self) -> Vec<crate::types::BuybackQueueState> {
        self.queues
            .iter()
            .filter(|entry| entry.value().pending_sol > Decimal::ZERO)
            .map(|entry| crate::types::BuybackQueueState {
                token_mint: entry.key().clone(),
                pending_sol: entry.value().pending_sol,
                total_sol_spent: entry.value().total_sol_spent,
                total_tokens_burned: entry.value().total_tokens_burned,
                last_execution: entry.value().last_execution,
            })
            .collect()
    }
}

impl Default for BuybackEngine {
    fn default() -> Self {
        Self::new()
    }
}
