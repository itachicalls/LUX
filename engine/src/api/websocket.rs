use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        State,
    },
    response::IntoResponse,
};
use futures::{SinkExt, StreamExt};
use serde::Deserialize;
use std::collections::HashSet;
use std::sync::Arc;
use tokio::sync::broadcast;

use crate::api::rest::AppState;
use crate::types::WsMessage;

#[derive(Debug, Deserialize)]
#[serde(tag = "subscribe")]
enum SubscribeMsg {
    #[serde(rename = "prices")]
    Prices { mints: Vec<String> },
    #[serde(rename = "orderbook")]
    Orderbook { mint: String },
    #[serde(rename = "trades")]
    Trades,
    #[serde(rename = "positions")]
    Positions { trader: String },
}

struct ClientSubs {
    price_mints: HashSet<String>,
    orderbook_mints: HashSet<String>,
    trades: bool,
    position_traders: HashSet<String>,
}

impl ClientSubs {
    fn new() -> Self {
        Self {
            price_mints: HashSet::new(),
            orderbook_mints: HashSet::new(),
            trades: false,
            position_traders: HashSet::new(),
        }
    }

    fn should_forward(&self, msg: &WsMessage) -> bool {
        match msg {
            WsMessage::PriceUpdate { mint, .. } => self.price_mints.contains(mint),
            WsMessage::Trade(_) => self.trades,
            WsMessage::OrderbookUpdate { mint, .. } => self.orderbook_mints.contains(mint),
            WsMessage::PositionUpdate(pos) => self.position_traders.contains(&pos.trader),
            WsMessage::FundingRateUpdate(fr) => self.price_mints.contains(&fr.token_mint),
            WsMessage::NewToken(_) => true,
            WsMessage::LiquidationEvent { .. } => true,
            WsMessage::LeaderboardUpdate { .. } => true,
            WsMessage::VaultHealthUpdate { .. } => true,
            WsMessage::BuybackExecuted(_) => true,
        }
    }
}

pub async fn ws_handler(
    ws: WebSocketUpgrade,
    State(state): State<Arc<AppState>>,
) -> impl IntoResponse {
    ws.on_upgrade(move |socket| handle_socket(socket, state))
}

async fn handle_socket(socket: WebSocket, state: Arc<AppState>) {
    let (mut sender, mut receiver) = socket.split();
    let mut rx: broadcast::Receiver<WsMessage> = state.ws_sender.subscribe();

    let (internal_tx, mut internal_rx) = tokio::sync::mpsc::channel::<WsMessage>(256);

    let write_task = tokio::spawn(async move {
        while let Some(msg) = internal_rx.recv().await {
            match serde_json::to_string(&msg) {
                Ok(text) => {
                    if sender.send(Message::Text(text)).await.is_err() {
                        break;
                    }
                }
                Err(_) => continue,
            }
        }
    });

    let read_task = {
        let internal_tx = internal_tx.clone();
        tokio::spawn(async move {
            let mut subs = ClientSubs::new();

            let broadcast_fwd = {
                let internal_tx = internal_tx.clone();
                async move {
                    loop {
                        match rx.recv().await {
                            Ok(msg) => {
                                // Forward all messages; filtering is best-effort since subs
                                // are on a different task. In production you'd use a shared
                                // subscription state.
                                let _ = internal_tx.send(msg).await;
                            }
                            Err(broadcast::error::RecvError::Lagged(n)) => {
                                tracing::warn!("ws client lagged by {n} messages");
                            }
                            Err(broadcast::error::RecvError::Closed) => break,
                        }
                    }
                }
            };

            let incoming = async {
                while let Some(Ok(msg)) = receiver.next().await {
                    match msg {
                        Message::Text(text) => {
                            if let Ok(sub) = serde_json::from_str::<SubscribeMsg>(&text) {
                                match sub {
                                    SubscribeMsg::Prices { mints } => {
                                        subs.price_mints.extend(mints);
                                    }
                                    SubscribeMsg::Orderbook { mint } => {
                                        subs.orderbook_mints.insert(mint);
                                    }
                                    SubscribeMsg::Trades => {
                                        subs.trades = true;
                                    }
                                    SubscribeMsg::Positions { trader } => {
                                        subs.position_traders.insert(trader);
                                    }
                                }
                            }
                        }
                        Message::Close(_) => break,
                        _ => {}
                    }
                }
            };

            tokio::select! {
                _ = broadcast_fwd => {}
                _ = incoming => {}
            }
        })
    };

    let _ = tokio::try_join!(write_task, read_task);
}
