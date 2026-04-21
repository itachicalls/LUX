use dashmap::DashMap;
use rust_decimal::Decimal;
use tokio::sync::broadcast;
use uuid::Uuid;

use crate::types::{Order, OrderType, Side, Trade};

use super::orderbook::OrderBook;

#[derive(Debug, thiserror::Error)]
pub enum MatchingError {
    #[error("orderbook not found for mint {0}")]
    BookNotFound(String),
    #[error("order not found: {0}")]
    OrderNotFound(Uuid),
    #[error("zero size order")]
    ZeroSize,
}

pub struct MatchingEngine {
    books: DashMap<String, OrderBook>,
    trade_sender: broadcast::Sender<Trade>,
}

impl MatchingEngine {
    pub fn new() -> Self {
        let (trade_sender, _) = broadcast::channel(10_000);
        Self {
            books: DashMap::new(),
            trade_sender,
        }
    }

    pub fn get_or_create_book(&self, token_mint: &str) -> dashmap::mapref::one::RefMut<'_, String, OrderBook> {
        self.books
            .entry(token_mint.to_string())
            .or_insert_with(|| OrderBook::new(token_mint.to_string()))
    }

    pub fn submit_order(&self, order: Order) -> Result<Vec<Trade>, MatchingError> {
        if order.size <= Decimal::ZERO {
            return Err(MatchingError::ZeroSize);
        }

        let mut book = self.get_or_create_book(&order.token_mint);
        let token_mint = order.token_mint.clone();
        let taker_side = order.side;
        let taker = order.trader.clone();

        let fills = match order.order_type {
            OrderType::Market => book.match_market_order(order.side, order.remaining_size),
            OrderType::Limit => {
                let (fills, _remainder) = book.match_limit_order(order);
                fills
            }
        };

        let fee_rate = Decimal::new(5, 4); // 0.05% taker fee

        let trades: Vec<Trade> = fills
            .into_iter()
            .map(|(resting_order, fill_size)| {
                let price = resting_order.price;
                let notional = price * fill_size;
                let fee = notional * fee_rate;

                let (buyer, seller) = match taker_side {
                    Side::Long => (taker.clone(), resting_order.trader.clone()),
                    Side::Short => (resting_order.trader.clone(), taker.clone()),
                };

                Trade {
                    id: Uuid::new_v4(),
                    token_mint: token_mint.clone(),
                    buyer,
                    seller,
                    price,
                    size: fill_size,
                    side: taker_side,
                    fee,
                    timestamp: chrono::Utc::now(),
                }
            })
            .collect();

        for trade in &trades {
            let _ = self.trade_sender.send(trade.clone());
        }

        Ok(trades)
    }

    pub fn cancel_order(
        &self,
        token_mint: &str,
        order_id: Uuid,
    ) -> Result<Order, MatchingError> {
        let mut book = self
            .books
            .get_mut(token_mint)
            .ok_or_else(|| MatchingError::BookNotFound(token_mint.to_string()))?;

        book.cancel_order(order_id)
            .ok_or(MatchingError::OrderNotFound(order_id))
    }

    pub fn get_orderbook_snapshot(
        &self,
        token_mint: &str,
        depth: usize,
    ) -> (Vec<(Decimal, Decimal)>, Vec<(Decimal, Decimal)>) {
        match self.books.get(token_mint) {
            Some(book) => (book.get_bids(depth), book.get_asks(depth)),
            None => (vec![], vec![]),
        }
    }

    pub fn subscribe_trades(&self) -> broadcast::Receiver<Trade> {
        self.trade_sender.subscribe()
    }

    pub fn trade_sender(&self) -> &broadcast::Sender<Trade> {
        &self.trade_sender
    }
}

impl Default for MatchingEngine {
    fn default() -> Self {
        Self::new()
    }
}
