use anchor_lang::prelude::*;

declare_id!("Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS");

const PRECISION: u128 = 1_000_000_000;
const LIQUIDATION_PENALTY_BPS: u16 = 250; // 2.5% of margin
/// 60% vault / 30% liquidator / 10% protocol
const VAULT_SHARE_BPS: u16 = 6000;
const LIQUIDATOR_REWARD_BPS: u16 = 3000;
const PROTOCOL_SHARE_BPS: u16 = 1000;
#[allow(dead_code)]
const ADL_THRESHOLD_BPS: u16 = 2000;
const DEFAULT_MAINTENANCE_RATE_BPS: u16 = 250;
const SEED_SETTLEMENT_CONFIG: &[u8] = b"settlement_config";
const SEED_POSITION: &[u8] = b"position";

#[program]
pub mod lux_settlement {
    use super::*;

    pub fn initialize(ctx: Context<Initialize>) -> Result<()> {
        let config = &mut ctx.accounts.settlement_config;
        config.authority = ctx.accounts.authority.key();
        config.total_settlements = 0;
        config.total_liquidations = 0;
        config.bump = ctx.bumps.settlement_config;
        Ok(())
    }

    pub fn open_position(
        ctx: Context<OpenPosition>,
        token_mint: Pubkey,
        is_long: bool,
        size: u64,
        leverage: u64,
        entry_price: u64,
        position_id: u64,
    ) -> Result<()> {
        require!(size > 0, LuxSettlementError::InsufficientMargin);
        require!(leverage > 0, LuxSettlementError::InsufficientMargin);

        let margin = (size as u128)
            .checked_mul(entry_price as u128)
            .ok_or(LuxSettlementError::MathOverflow)?
            .checked_div(PRECISION)
            .ok_or(LuxSettlementError::MathOverflow)?
            .checked_div(leverage as u128)
            .ok_or(LuxSettlementError::MathOverflow)? as u64;

        let maint_scaled = (DEFAULT_MAINTENANCE_RATE_BPS as u128)
            .checked_mul(PRECISION)
            .ok_or(LuxSettlementError::MathOverflow)?
            .checked_div(10_000)
            .ok_or(LuxSettlementError::MathOverflow)?;

        let leverage_component = PRECISION
            .checked_div(leverage as u128)
            .ok_or(LuxSettlementError::MathOverflow)?;

        let liquidation_price = if is_long {
            let factor = PRECISION
                .checked_sub(leverage_component)
                .ok_or(LuxSettlementError::MathOverflow)?
                .checked_add(maint_scaled)
                .ok_or(LuxSettlementError::MathOverflow)?;
            (entry_price as u128)
                .checked_mul(factor)
                .ok_or(LuxSettlementError::MathOverflow)?
                .checked_div(PRECISION)
                .ok_or(LuxSettlementError::MathOverflow)? as u64
        } else {
            let factor = PRECISION
                .checked_add(leverage_component)
                .ok_or(LuxSettlementError::MathOverflow)?
                .checked_sub(maint_scaled)
                .ok_or(LuxSettlementError::MathOverflow)?;
            (entry_price as u128)
                .checked_mul(factor)
                .ok_or(LuxSettlementError::MathOverflow)?
                .checked_div(PRECISION)
                .ok_or(LuxSettlementError::MathOverflow)? as u64
        };

        let clock = Clock::get()?;
        let position = &mut ctx.accounts.position;
        position.owner = ctx.accounts.owner.key();
        position.token_mint = token_mint;
        position.position_id = position_id;
        position.is_long = is_long;
        position.size = size;
        position.entry_price = entry_price;
        position.margin = margin;
        position.leverage = leverage;
        position.liquidation_price = liquidation_price;
        position.unrealized_pnl = 0;
        position.funding_accrued = 0;
        position.opened_at = clock.unix_timestamp;
        position.last_funding_at = clock.unix_timestamp;
        position.is_open = true;
        position.bump = ctx.bumps.position;

        emit!(PositionOpened {
            owner: ctx.accounts.owner.key(),
            token_mint,
            position_id,
            is_long,
            size,
            entry_price,
            leverage,
            liquidation_price,
            margin,
            timestamp: clock.unix_timestamp,
        });

        Ok(())
    }

    pub fn close_position(ctx: Context<ClosePosition>, realized_pnl: i64) -> Result<()> {
        let position = &mut ctx.accounts.position;
        require!(position.is_open, LuxSettlementError::PositionNotOpen);

        position.is_open = false;
        position.unrealized_pnl = realized_pnl;

        let clock = Clock::get()?;
        emit!(PositionClosed {
            owner: position.owner,
            token_mint: position.token_mint,
            position_id: position.position_id,
            realized_pnl,
            timestamp: clock.unix_timestamp,
        });

        Ok(())
    }

    pub fn settle_pnl(ctx: Context<SettlePnl>, pnl_amount: i64) -> Result<()> {
        let config = &mut ctx.accounts.settlement_config;
        config.total_settlements = config
            .total_settlements
            .checked_add(1)
            .ok_or(LuxSettlementError::MathOverflow)?;

        let position = &ctx.accounts.position;

        if pnl_amount > 0 {
            let payout = pnl_amount as u64;
            let vault_info = ctx.accounts.settlement_vault.to_account_info();
            let user_info = ctx.accounts.owner.to_account_info();
            **vault_info.try_borrow_mut_lamports()? = vault_info
                .lamports()
                .checked_sub(payout)
                .ok_or(LuxSettlementError::InsufficientMargin)?;
            **user_info.try_borrow_mut_lamports()? = user_info
                .lamports()
                .checked_add(payout)
                .ok_or(LuxSettlementError::MathOverflow)?;
        } else if pnl_amount < 0 {
            let loss = pnl_amount.unsigned_abs();
            let user_info = ctx.accounts.owner.to_account_info();
            let vault_info = ctx.accounts.settlement_vault.to_account_info();
            **user_info.try_borrow_mut_lamports()? = user_info
                .lamports()
                .checked_sub(loss)
                .ok_or(LuxSettlementError::InsufficientMargin)?;
            **vault_info.try_borrow_mut_lamports()? = vault_info
                .lamports()
                .checked_add(loss)
                .ok_or(LuxSettlementError::MathOverflow)?;
        }

        let clock = Clock::get()?;
        emit!(PnlSettled {
            owner: position.owner,
            token_mint: position.token_mint,
            pnl_amount,
            timestamp: clock.unix_timestamp,
        });

        Ok(())
    }

    pub fn liquidate(ctx: Context<Liquidate>) -> Result<()> {
        let position = &mut ctx.accounts.position;
        require!(position.is_open, LuxSettlementError::PositionNotOpen);

        // 2.5% of margin as total penalty
        let penalty = (position.margin as u128)
            .checked_mul(LIQUIDATION_PENALTY_BPS as u128)
            .ok_or(LuxSettlementError::MathOverflow)?
            .checked_div(10_000)
            .ok_or(LuxSettlementError::MathOverflow)? as u64;

        // 60/30/10 split: vault / liquidator / protocol
        let vault_portion = (penalty as u128)
            .checked_mul(VAULT_SHARE_BPS as u128)
            .ok_or(LuxSettlementError::MathOverflow)?
            .checked_div(10_000)
            .ok_or(LuxSettlementError::MathOverflow)? as u64;

        let liquidator_reward = (penalty as u128)
            .checked_mul(LIQUIDATOR_REWARD_BPS as u128)
            .ok_or(LuxSettlementError::MathOverflow)?
            .checked_div(10_000)
            .ok_or(LuxSettlementError::MathOverflow)? as u64;

        let protocol_portion = (penalty as u128)
            .checked_mul(PROTOCOL_SHARE_BPS as u128)
            .ok_or(LuxSettlementError::MathOverflow)?
            .checked_div(10_000)
            .ok_or(LuxSettlementError::MathOverflow)? as u64;

        let remaining_margin = position
            .margin
            .checked_sub(penalty)
            .ok_or(LuxSettlementError::InsufficientMargin)?;

        position.is_open = false;

        let config = &mut ctx.accounts.settlement_config;
        config.total_liquidations = config
            .total_liquidations
            .checked_add(1)
            .ok_or(LuxSettlementError::MathOverflow)?;

        let clock = Clock::get()?;
        emit!(Liquidated {
            owner: position.owner,
            token_mint: position.token_mint,
            position_id: position.position_id,
            penalty,
            liquidator_reward,
            vault_portion,
            protocol_portion,
            remaining_margin,
            timestamp: clock.unix_timestamp,
        });

        Ok(())
    }

    pub fn auto_deleverage(ctx: Context<AutoDeleverage>, reduction_bps: u16) -> Result<()> {
        require!(
            reduction_bps > 0 && reduction_bps < 10_000,
            LuxSettlementError::InvalidReduction
        );

        let position = &mut ctx.accounts.position;
        require!(position.is_open, LuxSettlementError::PositionNotOpen);

        let new_size = (position.size as u128)
            .checked_mul((10_000u128).checked_sub(reduction_bps as u128).ok_or(LuxSettlementError::MathOverflow)?)
            .ok_or(LuxSettlementError::MathOverflow)?
            .checked_div(10_000)
            .ok_or(LuxSettlementError::MathOverflow)? as u64;

        let reduced_amount = position
            .size
            .checked_sub(new_size)
            .ok_or(LuxSettlementError::MathOverflow)?;
        let margin_released = (position.margin as u128)
            .checked_mul(reduction_bps as u128)
            .ok_or(LuxSettlementError::MathOverflow)?
            .checked_div(10_000)
            .ok_or(LuxSettlementError::MathOverflow)? as u64;

        position.size = new_size;
        position.margin = position
            .margin
            .checked_sub(margin_released)
            .ok_or(LuxSettlementError::MathOverflow)?;

        let _ = reduced_amount;

        let clock = Clock::get()?;
        emit!(AutoDeleveraged {
            token_mint: position.token_mint,
            positions_affected: 1,
            reduction_bps,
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
        space = 8 + SettlementConfig::SIZE,
        seeds = [SEED_SETTLEMENT_CONFIG],
        bump,
    )]
    pub settlement_config: Account<'info, SettlementConfig>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(
    token_mint: Pubkey,
    is_long: bool,
    size: u64,
    leverage: u64,
    entry_price: u64,
    position_id: u64,
)]
pub struct OpenPosition<'info> {
    #[account(
        mut,
        constraint = authority.key() == settlement_config.authority @ LuxSettlementError::InvalidAuthority,
    )]
    pub authority: Signer<'info>,

    /// CHECK: Position owner — the trader on whose behalf the engine opens
    pub owner: UncheckedAccount<'info>,

    #[account(seeds = [SEED_SETTLEMENT_CONFIG], bump = settlement_config.bump)]
    pub settlement_config: Account<'info, SettlementConfig>,

    #[account(
        init,
        payer = authority,
        space = 8 + Position::SIZE,
        seeds = [
            SEED_POSITION,
            owner.key().as_ref(),
            token_mint.as_ref(),
            &position_id.to_le_bytes(),
        ],
        bump,
    )]
    pub position: Account<'info, Position>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ClosePosition<'info> {
    #[account(
        constraint = authority.key() == settlement_config.authority @ LuxSettlementError::InvalidAuthority,
    )]
    pub authority: Signer<'info>,

    #[account(seeds = [SEED_SETTLEMENT_CONFIG], bump = settlement_config.bump)]
    pub settlement_config: Account<'info, SettlementConfig>,

    #[account(
        mut,
        seeds = [
            SEED_POSITION,
            position.owner.as_ref(),
            position.token_mint.as_ref(),
            &position.position_id.to_le_bytes(),
        ],
        bump = position.bump,
        constraint = position.is_open @ LuxSettlementError::PositionNotOpen,
    )]
    pub position: Account<'info, Position>,
}

#[derive(Accounts)]
pub struct SettlePnl<'info> {
    #[account(
        constraint = authority.key() == settlement_config.authority @ LuxSettlementError::InvalidAuthority,
    )]
    pub authority: Signer<'info>,

    #[account(
        mut,
        seeds = [SEED_SETTLEMENT_CONFIG],
        bump = settlement_config.bump,
    )]
    pub settlement_config: Account<'info, SettlementConfig>,

    #[account(
        seeds = [
            SEED_POSITION,
            position.owner.as_ref(),
            position.token_mint.as_ref(),
            &position.position_id.to_le_bytes(),
        ],
        bump = position.bump,
    )]
    pub position: Account<'info, Position>,

    /// CHECK: The position owner receiving or paying PnL
    #[account(mut, constraint = owner.key() == position.owner @ LuxSettlementError::InvalidAuthority)]
    pub owner: UncheckedAccount<'info>,

    /// CHECK: Settlement vault PDA controlled by the engine authority for PnL payouts
    #[account(mut)]
    pub settlement_vault: UncheckedAccount<'info>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Liquidate<'info> {
    #[account(
        constraint = authority.key() == settlement_config.authority @ LuxSettlementError::InvalidAuthority,
    )]
    pub authority: Signer<'info>,

    #[account(
        mut,
        seeds = [SEED_SETTLEMENT_CONFIG],
        bump = settlement_config.bump,
    )]
    pub settlement_config: Account<'info, SettlementConfig>,

    #[account(
        mut,
        seeds = [
            SEED_POSITION,
            position.owner.as_ref(),
            position.token_mint.as_ref(),
            &position.position_id.to_le_bytes(),
        ],
        bump = position.bump,
        constraint = position.is_open @ LuxSettlementError::PositionNotOpen,
    )]
    pub position: Account<'info, Position>,
}

#[derive(Accounts)]
pub struct AutoDeleverage<'info> {
    #[account(
        constraint = authority.key() == settlement_config.authority @ LuxSettlementError::InvalidAuthority,
    )]
    pub authority: Signer<'info>,

    #[account(seeds = [SEED_SETTLEMENT_CONFIG], bump = settlement_config.bump)]
    pub settlement_config: Account<'info, SettlementConfig>,

    #[account(
        mut,
        seeds = [
            SEED_POSITION,
            position.owner.as_ref(),
            position.token_mint.as_ref(),
            &position.position_id.to_le_bytes(),
        ],
        bump = position.bump,
        constraint = position.is_open @ LuxSettlementError::PositionNotOpen,
    )]
    pub position: Account<'info, Position>,
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

#[account]
pub struct SettlementConfig {
    pub authority: Pubkey,
    pub total_settlements: u64,
    pub total_liquidations: u64,
    pub bump: u8,
}

impl SettlementConfig {
    pub const SIZE: usize = 32 + 8 + 8 + 1; // 49
}

#[account]
pub struct Position {
    pub owner: Pubkey,
    pub token_mint: Pubkey,
    pub position_id: u64,
    pub is_long: bool,
    pub size: u64,
    pub entry_price: u64,
    pub margin: u64,
    pub leverage: u64,
    pub liquidation_price: u64,
    pub unrealized_pnl: i64,
    pub funding_accrued: i64,
    pub opened_at: i64,
    pub last_funding_at: i64,
    pub is_open: bool,
    pub bump: u8,
}

impl Position {
    pub const SIZE: usize = 32 + 32 + 8 + 1 + 8 + 8 + 8 + 8 + 8 + 8 + 8 + 8 + 8 + 1 + 1; // 147
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

#[event]
pub struct PositionOpened {
    pub owner: Pubkey,
    pub token_mint: Pubkey,
    pub position_id: u64,
    pub is_long: bool,
    pub size: u64,
    pub entry_price: u64,
    pub leverage: u64,
    pub liquidation_price: u64,
    pub margin: u64,
    pub timestamp: i64,
}

#[event]
pub struct PositionClosed {
    pub owner: Pubkey,
    pub token_mint: Pubkey,
    pub position_id: u64,
    pub realized_pnl: i64,
    pub timestamp: i64,
}

#[event]
pub struct PnlSettled {
    pub owner: Pubkey,
    pub token_mint: Pubkey,
    pub pnl_amount: i64,
    pub timestamp: i64,
}

#[event]
pub struct Liquidated {
    pub owner: Pubkey,
    pub token_mint: Pubkey,
    pub position_id: u64,
    pub penalty: u64,
    pub liquidator_reward: u64,
    pub vault_portion: u64,
    pub protocol_portion: u64,
    pub remaining_margin: u64,
    pub timestamp: i64,
}

#[event]
pub struct AutoDeleveraged {
    pub token_mint: Pubkey,
    pub positions_affected: u32,
    pub reduction_bps: u16,
    pub timestamp: i64,
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

#[error_code]
pub enum LuxSettlementError {
    #[msg("Invalid authority")]
    InvalidAuthority,
    #[msg("Position is not open")]
    PositionNotOpen,
    #[msg("Position is already closed")]
    PositionAlreadyClosed,
    #[msg("Insufficient margin")]
    InsufficientMargin,
    #[msg("Math overflow")]
    MathOverflow,
    #[msg("Invalid reduction basis points")]
    InvalidReduction,
}
