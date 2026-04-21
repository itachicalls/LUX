use chrono::Utc;
use rust_decimal::Decimal;
use std::cmp::Reverse;
use std::collections::{BTreeMap, VecDeque};
use uuid::Uuid;

use crate::types::{Order, OrderStatus, Side};

#[derive(Debug, Clone)]
pub struct PriceLevel {
    pub price: Decimal,
    pub orders: VecDeque<Order>,
    pub total_size: Decimal,
}

impl PriceLevel {
    fn new(price: Decimal) -> Self {
        Self {
            price,
            orders: VecDeque::new(),
            total_size: Decimal::ZERO,
        }
    }

    fn add_order(&mut self, order: Order) {
        self.total_size += order.remaining_size;
        self.orders.push_back(order);
    }

    fn remove_order(&mut self, order_id: Uuid) -> Option<Order> {
        if let Some(pos) = self.orders.iter().position(|o| o.id == order_id) {
            let order = self.orders.remove(pos).unwrap();
            self.total_size -= order.remaining_size;
            Some(order)
        } else {
            None
        }
    }

    fn is_empty(&self) -> bool {
        self.orders.is_empty()
    }
}

#[derive(Debug, Clone)]
pub struct OrderBook {
    pub bids: BTreeMap<Reverse<Decimal>, PriceLevel>,
    pub asks: BTreeMap<Decimal, PriceLevel>,
    pub token_mint: String,
    order_index: std::collections::HashMap<Uuid, (Side, Decimal)>,
}

impl OrderBook {
    pub fn new(token_mint: String) -> Self {
        Self {
            bids: BTreeMap::new(),
            asks: BTreeMap::new(),
            token_mint,
            order_index: std::collections::HashMap::new(),
        }
    }

    pub fn add_order(&mut self, order: Order) {
        let price = order.price;
        let side = order.side;
        let id = order.id;

        match side {
            Side::Long => {
                self.bids
                    .entry(Reverse(price))
                    .or_insert_with(|| PriceLevel::new(price))
                    .add_order(order);
            }
            Side::Short => {
                self.asks
                    .entry(price)
                    .or_insert_with(|| PriceLevel::new(price))
                    .add_order(order);
            }
        }

        self.order_index.insert(id, (side, price));
    }

    pub fn cancel_order(&mut self, order_id: Uuid) -> Option<Order> {
        let (side, price) = self.order_index.remove(&order_id)?;

        let removed = match side {
            Side::Long => {
                let level = self.bids.get_mut(&Reverse(price))?;
                let order = level.remove_order(order_id);
                if level.is_empty() {
                    self.bids.remove(&Reverse(price));
                }
                order
            }
            Side::Short => {
                let level = self.asks.get_mut(&price)?;
                let order = level.remove_order(order_id);
                if level.is_empty() {
                    self.asks.remove(&price);
                }
                order
            }
        };

        if let Some(mut order) = removed {
            order.status = OrderStatus::Cancelled;
            order.updated_at = Utc::now();
            Some(order)
        } else {
            None
        }
    }

    pub fn best_bid(&self) -> Option<Decimal> {
        self.bids.iter().next().map(|(Reverse(p), _)| *p)
    }

    pub fn best_ask(&self) -> Option<Decimal> {
        self.asks.iter().next().map(|(p, _)| *p)
    }

    pub fn get_bids(&self, depth: usize) -> Vec<(Decimal, Decimal)> {
        self.bids
            .iter()
            .take(depth)
            .map(|(Reverse(price), level)| (*price, level.total_size))
            .collect()
    }

    pub fn get_asks(&self, depth: usize) -> Vec<(Decimal, Decimal)> {
        self.asks
            .iter()
            .take(depth)
            .map(|(price, level)| (*price, level.total_size))
            .collect()
    }

    /// Match a market order against the book. Returns matched resting orders and fill sizes.
    pub fn match_market_order(&mut self, side: Side, mut size: Decimal) -> Vec<(Order, Decimal)> {
        let mut fills: Vec<(Order, Decimal)> = Vec::new();

        match side {
            Side::Long => {
                let mut exhausted_prices = Vec::new();
                for (key, level) in self.asks.iter_mut() {
                    if size <= Decimal::ZERO {
                        break;
                    }
                    while let Some(mut resting) = level.orders.pop_front() {
                        if size <= Decimal::ZERO {
                            level.orders.push_front(resting);
                            break;
                        }
                        let fill_size = size.min(resting.remaining_size);
                        size -= fill_size;
                        level.total_size -= fill_size;
                        resting.filled_size += fill_size;
                        resting.remaining_size -= fill_size;
                        resting.updated_at = Utc::now();

                        if resting.remaining_size <= Decimal::ZERO {
                            resting.status = OrderStatus::Filled;
                            self.order_index.remove(&resting.id);
                            fills.push((resting, fill_size));
                        } else {
                            resting.status = OrderStatus::PartiallyFilled;
                            let returned = resting.clone();
                            level.orders.push_front(resting);
                            fills.push((returned, fill_size));
                        }
                    }
                    if level.is_empty() {
                        exhausted_prices.push(*key);
                    }
                }
                for price in exhausted_prices {
                    self.asks.remove(&price);
                }
            }
            Side::Short => {
                let mut exhausted_prices = Vec::new();
                for (key, level) in self.bids.iter_mut() {
                    if size <= Decimal::ZERO {
                        break;
                    }
                    while let Some(mut resting) = level.orders.pop_front() {
                        if size <= Decimal::ZERO {
                            level.orders.push_front(resting);
                            break;
                        }
                        let fill_size = size.min(resting.remaining_size);
                        size -= fill_size;
                        level.total_size -= fill_size;
                        resting.filled_size += fill_size;
                        resting.remaining_size -= fill_size;
                        resting.updated_at = Utc::now();

                        if resting.remaining_size <= Decimal::ZERO {
                            resting.status = OrderStatus::Filled;
                            self.order_index.remove(&resting.id);
                            fills.push((resting, fill_size));
                        } else {
                            resting.status = OrderStatus::PartiallyFilled;
                            let returned = resting.clone();
                            level.orders.push_front(resting);
                            fills.push((returned, fill_size));
                        }
                    }
                    if level.is_empty() {
                        exhausted_prices.push(*key);
                    }
                }
                for price in exhausted_prices {
                    self.bids.remove(&price);
                }
            }
        }

        fills
    }

    /// Match a limit order. Returns (fills, optional remainder to rest on book).
    pub fn match_limit_order(
        &mut self,
        mut order: Order,
    ) -> (Vec<(Order, Decimal)>, Option<Order>) {
        let mut fills: Vec<(Order, Decimal)> = Vec::new();
        let mut remaining = order.remaining_size;

        match order.side {
            Side::Long => {
                let mut exhausted_prices = Vec::new();
                for (key, level) in self.asks.iter_mut() {
                    if remaining <= Decimal::ZERO || level.price > order.price {
                        break;
                    }
                    while let Some(mut resting) = level.orders.pop_front() {
                        if remaining <= Decimal::ZERO {
                            level.orders.push_front(resting);
                            break;
                        }
                        let fill_size = remaining.min(resting.remaining_size);
                        remaining -= fill_size;
                        level.total_size -= fill_size;
                        resting.filled_size += fill_size;
                        resting.remaining_size -= fill_size;
                        resting.updated_at = Utc::now();

                        if resting.remaining_size <= Decimal::ZERO {
                            resting.status = OrderStatus::Filled;
                            self.order_index.remove(&resting.id);
                            fills.push((resting, fill_size));
                        } else {
                            resting.status = OrderStatus::PartiallyFilled;
                            let returned = resting.clone();
                            level.orders.push_front(resting);
                            fills.push((returned, fill_size));
                        }
                    }
                    if level.is_empty() {
                        exhausted_prices.push(*key);
                    }
                }
                for price in exhausted_prices {
                    self.asks.remove(&price);
                }
            }
            Side::Short => {
                let mut exhausted_prices = Vec::new();
                for (key, level) in self.bids.iter_mut() {
                    let Reverse(bid_price) = *key;
                    if remaining <= Decimal::ZERO || bid_price < order.price {
                        break;
                    }
                    while let Some(mut resting) = level.orders.pop_front() {
                        if remaining <= Decimal::ZERO {
                            level.orders.push_front(resting);
                            break;
                        }
                        let fill_size = remaining.min(resting.remaining_size);
                        remaining -= fill_size;
                        level.total_size -= fill_size;
                        resting.filled_size += fill_size;
                        resting.remaining_size -= fill_size;
                        resting.updated_at = Utc::now();

                        if resting.remaining_size <= Decimal::ZERO {
                            resting.status = OrderStatus::Filled;
                            self.order_index.remove(&resting.id);
                            fills.push((resting, fill_size));
                        } else {
                            resting.status = OrderStatus::PartiallyFilled;
                            let returned = resting.clone();
                            level.orders.push_front(resting);
                            fills.push((returned, fill_size));
                        }
                    }
                    if level.is_empty() {
                        exhausted_prices.push(*key);
                    }
                }
                for price in exhausted_prices {
                    self.bids.remove(&price);
                }
            }
        }

        let filled = order.size - remaining;
        order.filled_size = filled;
        order.remaining_size = remaining;
        order.updated_at = Utc::now();

        if remaining <= Decimal::ZERO {
            order.status = OrderStatus::Filled;
            (fills, None)
        } else if filled > Decimal::ZERO {
            order.status = OrderStatus::PartiallyFilled;
            self.add_order(order.clone());
            (fills, Some(order))
        } else {
            order.status = OrderStatus::Open;
            self.add_order(order.clone());
            (fills, Some(order))
        }
    }
}
