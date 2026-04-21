use ed25519_dalek::SigningKey;
use rand::rngs::OsRng;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

const SUFFIX: &str = "LUX";

pub struct LuxKeypair {
    pub signing_key: SigningKey,
    pub pubkey_b58: String,
}

impl LuxKeypair {
    fn generate() -> Self {
        let signing_key = SigningKey::generate(&mut OsRng);
        let verifying_key = signing_key.verifying_key();
        let pubkey_b58 = bs58::encode(verifying_key.as_bytes()).into_string();
        Self {
            signing_key,
            pubkey_b58,
        }
    }

    pub fn secret_b58(&self) -> String {
        let mut full = [0u8; 64];
        full[..32].copy_from_slice(self.signing_key.as_bytes());
        full[32..].copy_from_slice(self.signing_key.verifying_key().as_bytes());
        bs58::encode(full).into_string()
    }
}

pub struct VanityGrinder;

impl VanityGrinder {
    pub fn grind() -> LuxKeypair {
        loop {
            let kp = LuxKeypair::generate();
            if kp.pubkey_b58.ends_with(SUFFIX) {
                return kp;
            }
        }
    }

    pub fn grind_parallel(num_threads: usize) -> LuxKeypair {
        use std::thread;
        let found = Arc::new(AtomicBool::new(false));
        let (tx, rx) = std::sync::mpsc::channel();

        for _ in 0..num_threads {
            let found = found.clone();
            let tx = tx.clone();
            thread::spawn(move || {
                while !found.load(Ordering::Relaxed) {
                    let kp = LuxKeypair::generate();
                    if kp.pubkey_b58.ends_with(SUFFIX) {
                        found.store(true, Ordering::Relaxed);
                        let _ = tx.send(kp);
                        return;
                    }
                }
            });
        }
        drop(tx);
        rx.recv().expect("no keypair found")
    }

    pub fn grind_with_prefix_and_suffix(prefix: &str, suffix: &str) -> LuxKeypair {
        loop {
            let kp = LuxKeypair::generate();
            if kp.pubkey_b58.starts_with(prefix) && kp.pubkey_b58.ends_with(suffix) {
                return kp;
            }
        }
    }
}
