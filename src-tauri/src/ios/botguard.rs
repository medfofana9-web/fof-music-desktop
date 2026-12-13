//! iPhone stand-in for `potoken/botguard.rs`. BotGuard runs under deno_core (V8), which is not
//! built for iOS. Every bootstrap fails as `Fatal`, so `PoTokenGenerator` latches "runtime bad" on
//! the first try and the orchestrator resolves with the clients that need no PoToken
//! (VISIONOS, TVHTML5_SIMPLY), as it already does when the runtime cannot start on a desktop.

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("botguard runtime: {0}")]
    Fatal(String),
    #[allow(dead_code)]
    #[error("botguard: {0}")]
    Transient(String),
}

pub struct Minter {
    _private: (),
}

pub struct Bootstrap {
    pub minter: Minter,
    pub session_token: String,
    pub lifetime_secs: u64,
}

impl Minter {
    pub async fn spawn(_user_agent: String, _session_ident: String) -> Result<Bootstrap, Error> {
        Err(Error::Fatal("BotGuard isn't available on iPhone".into()))
    }

    pub async fn mint(&self, _ident: &str) -> Result<String, Error> {
        Err(Error::Fatal("BotGuard isn't available on iPhone".into()))
    }
}
