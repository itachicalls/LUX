use anchor_lang::prelude::*;
use anchor_spl::token::Mint;

declare_id!("Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS");

#[allow(dead_code)]
const PRECISION: u128 = 1_000_000_000;
const MAX_LEVERAGE_CAP: u64 = 10;
const MIN_LEVERAGE: u64 = 1;
const DEFAULT_MAINTENANCE_RATE_BPS: u16 = 250;
const UTILIZATION_CAP_BPS: u16 = 8000;
const SEED_VAULT_CONFIG: &[u8] = b"vault_config";
const SEED_TOKEN_VAULT: &[u8] = b"token_vault";
const SEED_USER_ACCOUNT: &[u8] = b"user_account";

/// Vault health tier thresholds (solvency ratio = balance / total_oi)
/// Healthy: >= 50%   → full leverage
/// Caution: 20-50%   → leverage halved
/// Critical: 10-20%  → max 2x, heavy side blocked
/// Emergency: <10%   → all new positions blocked, ADL triggered
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq)]
pub enum VaultHealthTier {
    Healthy,
    Caution,
    Critical,
    Emergency,
}

#[program]
pub mod lux_vault {
    use super::*;

    pub fn initialize(ctx: Context<Initialize>) -> Result<()> {
        let config = &mut ctx.accounts.vault_config;
        config.authority = ctx.accounts.authority.key();
        config.total_vaults = 0;
        config.bump = ctx.bumps.vault_config;
        Ok(())
    }

    pub fn create_token_vault(
        ctx: Context<CreateTokenVault>,
        dev_deposit: u64,
        perps_enabled: bool,
        creator_fee_recipient: Pubkey,
    ) -> Result<()> {
        require!(dev_deposit > 0, LuxVaultError::ZeroAmount);
        if perps_enabled {
            require!(
                dev_deposit >= 1_000_000_000, // 1 SOL minimum for perps
                LuxVaultError::InsufficientVaultDeposit
            );
        }

        anchor_lang::system_program::transfer(
            CpiContext::new(
                ctx.accounts.system_program.to_account_info(),
                anchor_lang::system_program::Transfer {
                    from: ctx.accounts.creator.to_account_info(),
                    to: ctx.accounts.token_vault.to_account_info(),
                },
            ),
            dev_deposit,
        )?;

        // OI starts at 3x balance, grows to 5x with age
        let oi_multiplier: u128 = 3;
        let max_oi = (dev_deposit as u128)
            .checked_mul(oi_multiplier)
            .ok_or(LuxVaultError::MathOverflow)? as u64;

        let clock = Clock::get()?;
        let vault = &mut ctx.accounts.token_vault;
        vault.token_mint = ctx.accounts.token_mint.key();
        vault.balance = dev_deposit;
        vault.dev_deposit = dev_deposit;
        vault.initial_deposit = dev_deposit;
        vault.fee_accumulated = 0;
        vault.liquidation_accumulated = 0;
        vault.max_open_interest = max_oi;
        vault.current_long_oi = 0;
        vault.current_short_oi = 0;
        vault.max_leverage = 2; // always starts at 2x
        vault.maintenance_rate_bps = DEFAULT_MAINTENANCE_RATE_BPS;
        vault.perps_enabled = perps_enabled;
        vault.creator_fee_recipient = creator_fee_recipient;
        vault.created_at = clock.unix_timestamp;
        vault.bump = ctx.bumps.token_vault;

        let config = &mut ctx.accounts.vault_config;
        config.total_vaults = config
            .total_vaults
            .checked_add(1)
            .ok_or(LuxVaultError::MathOverflow)?;

        emit!(VaultCreated {
            token_mint: ctx.accounts.token_mint.key(),
            dev_deposit,
            max_oi,
            perps_enabled,
            timestamp: clock.unix_timestamp,
        });

        Ok(())
    }

    pub fn create_user_account(ctx: Context<CreateUserAccount>) -> Result<()> {
        let clock = Clock::get()?;
        let user_account = &mut ctx.accounts.user_account;
        user_account.owner = ctx.accounts.owner.key();
        user_account.deposited_balance = 0;
        user_account.available_balance = 0;
        user_account.locked_margin = 0;
        user_account.total_pnl = 0;
        user_account.positions_count = 0;
        user_account.created_at = clock.unix_timestamp;
        user_account.bump = ctx.bumps.user_account;
        Ok(())
    }

    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        require!(amount > 0, LuxVaultError::ZeroAmount);

        anchor_lang::system_program::transfer(
            CpiContext::new(
                ctx.accounts.system_program.to_account_info(),
                anchor_lang::system_program::Transfer {
                    from: ctx.accounts.user.to_account_info(),
                    to: ctx.accounts.vault_config.to_account_info(),
                },
            ),
            amount,
        )?;

        let user_account = &mut ctx.accounts.user_account;
        user_account.deposited_balance = user_account
            .deposited_balance
            .checked_add(amount)
            .ok_or(LuxVaultError::MathOverflow)?;
        user_account.available_balance = user_account
            .available_balance
            .checked_add(amount)
            .ok_or(LuxVaultError::MathOverflow)?;

        let clock = Clock::get()?;
        emit!(DepositEvent {
            user: ctx.accounts.user.key(),
            amount,
            new_balance: user_account.available_balance,
            timestamp: clock.unix_timestamp,
        });

        Ok(())
    }

    pub fn withdraw(ctx: Context<Withdraw>, amount: u64) -> Result<()> {
        require!(amount > 0, LuxVaultError::ZeroAmount);

        let user_account = &mut ctx.accounts.user_account;
        require!(
            amount <= user_account.available_balance,
            LuxVaultError::InsufficientBalance
        );

        user_account.deposited_balance = user_account
            .deposited_balance
            .checked_sub(amount)
            .ok_or(LuxVaultError::MathOverflow)?;
        user_account.available_balance = user_account
            .available_balance
            .checked_sub(amount)
            .ok_or(LuxVaultError::MathOverflow)?;

        let config_info = ctx.accounts.vault_config.to_account_info();
        let user_info = ctx.accounts.user.to_account_info();
        **config_info.try_borrow_mut_lamports()? = config_info
            .lamports()
            .checked_sub(amount)
            .ok_or(LuxVaultError::InsufficientVaultBalance)?;
        **user_info.try_borrow_mut_lamports()? = user_info
            .lamports()
            .checked_add(amount)
            .ok_or(LuxVaultError::MathOverflow)?;

        let clock = Clock::get()?;
        emit!(WithdrawalEvent {
            user: ctx.accounts.user.key(),
            amount,
            new_balance: user_account.available_balance,
            timestamp: clock.unix_timestamp,
        });

        Ok(())
    }

    pub fn fund_vault(ctx: Context<FundVault>, amount: u64) -> Result<()> {
        require!(amount > 0, LuxVaultError::ZeroAmount);

        anchor_lang::system_program::transfer(
            CpiContext::new(
                ctx.accounts.system_program.to_account_info(),
                anchor_lang::system_program::Transfer {
                    from: ctx.accounts.funder.to_account_info(),
                    to: ctx.accounts.token_vault.to_account_info(),
                },
            ),
            amount,
        )?;

        let vault = &mut ctx.accounts.token_vault;
        vault.balance = vault
            .balance
            .checked_add(amount)
            .ok_or(LuxVaultError::MathOverflow)?;
        vault.fee_accumulated = vault
            .fee_accumulated
            .checked_add(amount)
            .ok_or(LuxVaultError::MathOverflow)?;

        vault.max_open_interest = (vault.balance as u128)
            .checked_mul(UTILIZATION_CAP_BPS as u128)
            .ok_or(LuxVaultError::MathOverflow)?
            .checked_div(10_000)
            .ok_or(LuxVaultError::MathOverflow)? as u64;

        let clock = Clock::get()?;
        emit!(VaultFunded {
            token_mint: vault.token_mint,
            amount,
            new_balance: vault.balance,
            new_max_oi: vault.max_open_interest,
            timestamp: clock.unix_timestamp,
        });

        Ok(())
    }

    pub fn update_vault_params(
        ctx: Context<UpdateVaultParams>,
        max_leverage: u64,
        maintenance_rate_bps: u16,
    ) -> Result<()> {
        require!(
            max_leverage >= MIN_LEVERAGE && max_leverage <= MAX_LEVERAGE_CAP,
            LuxVaultError::LeverageExceeded
        );

        let vault = &mut ctx.accounts.token_vault;
        vault.max_leverage = max_leverage;
        vault.maintenance_rate_bps = maintenance_rate_bps;

        let clock = Clock::get()?;
        emit!(VaultParamsUpdated {
            token_mint: vault.token_mint,
            max_leverage,
            maintenance_rate_bps,
            timestamp: clock.unix_timestamp,
        });

        Ok(())
    }
}

// ---------------------------------------------------------------------------
// Accounts contexts
// ---------------------------------------------------------------------------

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,

    #[account(
        init,
        payer = authority,
        space = 8 + VaultConfig::SIZE,
        seeds = [SEED_VAULT_CONFIG],
        bump,
    )]
    pub vault_config: Account<'info, VaultConfig>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CreateTokenVault<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,

    #[account(
        mut,
        seeds = [SEED_VAULT_CONFIG],
        bump = vault_config.bump,
    )]
    pub vault_config: Account<'info, VaultConfig>,

    pub token_mint: Account<'info, Mint>,

    #[account(
        init,
        payer = creator,
        space = 8 + TokenVault::SIZE,
        seeds = [SEED_TOKEN_VAULT, token_mint.key().as_ref()],
        bump,
    )]
    pub token_vault: Account<'info, TokenVault>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CreateUserAccount<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,

    #[account(
        init,
        payer = owner,
        space = 8 + UserAccount::SIZE,
        seeds = [SEED_USER_ACCOUNT, owner.key().as_ref()],
        bump,
    )]
    pub user_account: Account<'info, UserAccount>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Deposit<'info> {
    #[account(mut)]
    pub user: Signer<'info>,

    #[account(
        mut,
        seeds = [SEED_USER_ACCOUNT, user.key().as_ref()],
        bump = user_account.bump,
    )]
    pub user_account: Account<'info, UserAccount>,

    #[account(
        mut,
        seeds = [SEED_VAULT_CONFIG],
        bump = vault_config.bump,
    )]
    pub vault_config: Account<'info, VaultConfig>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Withdraw<'info> {
    #[account(mut)]
    pub user: Signer<'info>,

    #[account(
        mut,
        seeds = [SEED_USER_ACCOUNT, user.key().as_ref()],
        bump = user_account.bump,
    )]
    pub user_account: Account<'info, UserAccount>,

    #[account(
        mut,
        seeds = [SEED_VAULT_CONFIG],
        bump = vault_config.bump,
    )]
    pub vault_config: Account<'info, VaultConfig>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct FundVault<'info> {
    #[account(mut)]
    pub funder: Signer<'info>,

    #[account(
        mut,
        seeds = [SEED_TOKEN_VAULT, token_vault.token_mint.as_ref()],
        bump = token_vault.bump,
    )]
    pub token_vault: Account<'info, TokenVault>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct UpdateVaultParams<'info> {
    #[account(
        constraint = authority.key() == vault_config.authority @ LuxVaultError::InvalidAuthority,
    )]
    pub authority: Signer<'info>,

    #[account(seeds = [SEED_VAULT_CONFIG], bump = vault_config.bump)]
    pub vault_config: Account<'info, VaultConfig>,

    #[account(
        mut,
        seeds = [SEED_TOKEN_VAULT, token_vault.token_mint.as_ref()],
        bump = token_vault.bump,
    )]
    pub token_vault: Account<'info, TokenVault>,
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

#[account]
pub struct VaultConfig {
    pub authority: Pubkey,
    pub total_vaults: u64,
    pub bump: u8,
}

impl VaultConfig {
    pub const SIZE: usize = 32 + 8 + 1; // 41
}

#[account]
pub struct TokenVault {
    pub token_mint: Pubkey,
    pub balance: u64,
    pub dev_deposit: u64,
    pub initial_deposit: u64,
    pub fee_accumulated: u64,
    pub liquidation_accumulated: u64,
    pub max_open_interest: u64,
    pub current_long_oi: u64,
    pub current_short_oi: u64,
    pub max_leverage: u64,
    pub maintenance_rate_bps: u16,
    pub perps_enabled: bool,
    pub creator_fee_recipient: Pubkey,
    pub created_at: i64,
    pub bump: u8,
}

impl TokenVault {
    // 32 + 8 + 8 + 8 + 8 + 8 + 8 + 8 + 8 + 8 + 2 + 1 + 32 + 8 + 1 = 148
    pub const SIZE: usize = 32 + 8 + 8 + 8 + 8 + 8 + 8 + 8 + 8 + 8 + 2 + 1 + 32 + 8 + 1;

    pub fn health_tier(&self) -> VaultHealthTier {
        let total_oi = self.current_long_oi.saturating_add(self.current_short_oi);
        if total_oi == 0 {
            return VaultHealthTier::Healthy;
        }
        // solvency = balance * 100 / total_oi (as percentage)
        let solvency_pct = (self.balance as u128)
            .checked_mul(100)
            .unwrap_or(0)
            .checked_div(total_oi as u128)
            .unwrap_or(0);
        if solvency_pct >= 50 {
            VaultHealthTier::Healthy
        } else if solvency_pct >= 20 {
            VaultHealthTier::Caution
        } else if solvency_pct >= 10 {
            VaultHealthTier::Critical
        } else {
            VaultHealthTier::Emergency
        }
    }

    /// Dynamic leverage: min(10, floor(2 + sqrt(age_days) * (balance / initial_deposit)))
    /// Then clamped by health tier.
    pub fn dynamic_leverage(&self, current_timestamp: i64) -> u64 {
        let age_secs = current_timestamp.saturating_sub(self.created_at).max(0) as f64;
        let age_days = age_secs / 86400.0;
        let age_factor = age_days.sqrt();

        let growth = if self.initial_deposit > 0 {
            self.balance as f64 / self.initial_deposit as f64
        } else {
            1.0
        };

        let raw = 2.0 + age_factor * growth;
        let base_lev = (raw.floor() as u64).max(2).min(MAX_LEVERAGE_CAP);

        match self.health_tier() {
            VaultHealthTier::Healthy => base_lev,
            VaultHealthTier::Caution => (base_lev / 2).max(2),
            VaultHealthTier::Critical => 2,
            VaultHealthTier::Emergency => 0,
        }
    }
}

#[account]
pub struct UserAccount {
    pub owner: Pubkey,
    pub deposited_balance: u64,
    pub available_balance: u64,
    pub locked_margin: u64,
    pub total_pnl: i64,
    pub positions_count: u16,
    pub created_at: i64,
    pub bump: u8,
}

impl UserAccount {
    pub const SIZE: usize = 32 + 8 + 8 + 8 + 8 + 2 + 8 + 1; // 75
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

#[event]
pub struct VaultCreated {
    pub token_mint: Pubkey,
    pub dev_deposit: u64,
    pub max_oi: u64,
    pub perps_enabled: bool,
    pub timestamp: i64,
}

#[event]
pub struct DepositEvent {
    pub user: Pubkey,
    pub amount: u64,
    pub new_balance: u64,
    pub timestamp: i64,
}

#[event]
pub struct WithdrawalEvent {
    pub user: Pubkey,
    pub amount: u64,
    pub new_balance: u64,
    pub timestamp: i64,
}

#[event]
pub struct VaultFunded {
    pub token_mint: Pubkey,
    pub amount: u64,
    pub new_balance: u64,
    pub new_max_oi: u64,
    pub timestamp: i64,
}

#[event]
pub struct VaultParamsUpdated {
    pub token_mint: Pubkey,
    pub max_leverage: u64,
    pub maintenance_rate_bps: u16,
    pub timestamp: i64,
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

#[error_code]
pub enum LuxVaultError {
    #[msg("Invalid authority")]
    InvalidAuthority,
    #[msg("Insufficient user balance")]
    InsufficientBalance,
    #[msg("Insufficient vault balance")]
    InsufficientVaultBalance,
    #[msg("Leverage exceeds allowed range")]
    LeverageExceeded,
    #[msg("Math overflow")]
    MathOverflow,
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("Minimum 1 SOL vault deposit required when perps are enabled")]
    InsufficientVaultDeposit,
}
