use anchor_lang::prelude::*;
use anchor_lang::system_program;
use anchor_spl::token::{self, Burn, Mint, MintTo, Token, TokenAccount};

declare_id!("Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS");

#[allow(dead_code)]
const PRECISION: u128 = 1_000_000_000;
#[allow(dead_code)]
const DEFAULT_CURVE_K: u64 = 1_000;
#[allow(dead_code)]
const DEFAULT_CURVE_N: u8 = 1;
#[allow(dead_code)]
const GRADUATION_THRESHOLD: u64 = 69_000_000_000;
const TOKEN_DECIMALS: u8 = 9;
const INITIAL_SUPPLY_CAP: u64 = 1_000_000_000_000_000_000;
#[allow(dead_code)]
const FEE_BPS: u16 = 100;
const SEED_FACTORY: &[u8] = b"lux_factory";
const SEED_CURVE: &[u8] = b"token_curve";

#[program]
pub mod lux_factory {
    use super::*;

    pub fn initialize(
        ctx: Context<Initialize>,
        graduation_threshold: u64,
        curve_k: u64,
        fee_bps: u16,
    ) -> Result<()> {
        require!(fee_bps <= 10_000, LuxFactoryError::InvalidFee);

        let factory = &mut ctx.accounts.factory;
        factory.authority = ctx.accounts.authority.key();
        factory.total_tokens_created = 0;
        factory.graduation_threshold = graduation_threshold;
        factory.curve_k = curve_k;
        factory.fee_bps = fee_bps;
        factory.protocol_fee_recipient = ctx.accounts.authority.key();
        factory.bump = ctx.bumps.factory;
        Ok(())
    }

    pub fn create_token(
        ctx: Context<CreateToken>,
        name: String,
        symbol: String,
        uri: String,
        perps_enabled: bool,
        vault_deposit: u64,
    ) -> Result<()> {
        let _ = uri;

        if perps_enabled {
            require!(
                vault_deposit >= 1_000_000_000, // minimum 1 SOL
                LuxFactoryError::InsufficientVaultDeposit
            );
        }

        let clock = Clock::get()?;

        let curve = &mut ctx.accounts.token_curve;
        curve.mint = ctx.accounts.mint.key();
        curve.creator = ctx.accounts.creator.key();
        curve.virtual_sol_reserves = 30_000_000_000;
        curve.real_sol_reserves = 0;
        curve.token_reserves = INITIAL_SUPPLY_CAP;
        curve.total_supply = INITIAL_SUPPLY_CAP;
        curve.graduated = false;
        curve.created_at = clock.unix_timestamp;
        curve.curve_k = ctx.accounts.factory.curve_k;
        curve.perps_enabled = perps_enabled;
        curve.vault_deposit = vault_deposit;
        curve.bump = ctx.bumps.token_curve;

        let factory = &mut ctx.accounts.factory;
        factory.total_tokens_created = factory
            .total_tokens_created
            .checked_add(1)
            .ok_or(LuxFactoryError::MathOverflow)?;

        emit!(TokenCreated {
            mint: ctx.accounts.mint.key(),
            creator: ctx.accounts.creator.key(),
            name,
            symbol,
            perps_enabled,
            vault_deposit,
            timestamp: clock.unix_timestamp,
        });

        Ok(())
    }

    pub fn buy(ctx: Context<Buy>, max_sol_cost: u64) -> Result<()> {
        require!(max_sol_cost > 0, LuxFactoryError::InsufficientSol);

        let curve = &mut ctx.accounts.token_curve;
        require!(!curve.graduated, LuxFactoryError::TokenAlreadyGraduated);

        let fee_bps = ctx.accounts.factory.fee_bps;
        let fee = (max_sol_cost as u128)
            .checked_mul(fee_bps as u128)
            .ok_or(LuxFactoryError::MathOverflow)?
            .checked_div(10_000)
            .ok_or(LuxFactoryError::MathOverflow)? as u64;
        let net_sol = max_sol_cost
            .checked_sub(fee)
            .ok_or(LuxFactoryError::MathOverflow)?;

        let numerator = (curve.token_reserves as u128)
            .checked_mul(net_sol as u128)
            .ok_or(LuxFactoryError::MathOverflow)?;
        let denominator = (curve.virtual_sol_reserves as u128)
            .checked_add(net_sol as u128)
            .ok_or(LuxFactoryError::MathOverflow)?;
        let output_tokens = numerator
            .checked_div(denominator)
            .ok_or(LuxFactoryError::MathOverflow)? as u64;

        require!(output_tokens > 0, LuxFactoryError::InsufficientTokens);
        require!(
            output_tokens <= curve.token_reserves,
            LuxFactoryError::InsufficientTokens
        );

        system_program::transfer(
            CpiContext::new(
                ctx.accounts.system_program.to_account_info(),
                system_program::Transfer {
                    from: ctx.accounts.buyer.to_account_info(),
                    to: ctx.accounts.token_curve.to_account_info(),
                },
            ),
            max_sol_cost,
        )?;

        let mint_key = curve.mint;
        let bump = curve.bump;
        let seeds: &[&[u8]] = &[SEED_CURVE, mint_key.as_ref(), &[bump]];
        let signer_seeds = &[seeds];

        token::mint_to(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                MintTo {
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.buyer_token_account.to_account_info(),
                    authority: ctx.accounts.token_curve.to_account_info(),
                },
                signer_seeds,
            ),
            output_tokens,
        )?;

        curve.virtual_sol_reserves = curve
            .virtual_sol_reserves
            .checked_add(net_sol)
            .ok_or(LuxFactoryError::MathOverflow)?;
        curve.real_sol_reserves = curve
            .real_sol_reserves
            .checked_add(max_sol_cost)
            .ok_or(LuxFactoryError::MathOverflow)?;
        curve.token_reserves = curve
            .token_reserves
            .checked_sub(output_tokens)
            .ok_or(LuxFactoryError::MathOverflow)?;

        let graduation_threshold = ctx.accounts.factory.graduation_threshold;
        if curve.real_sol_reserves >= graduation_threshold {
            curve.graduated = true;
        }

        let clock = Clock::get()?;
        emit!(TradeExecuted {
            mint: curve.mint,
            trader: ctx.accounts.buyer.key(),
            is_buy: true,
            sol_amount: max_sol_cost,
            token_amount: output_tokens,
            new_sol_reserves: curve.virtual_sol_reserves,
            new_token_reserves: curve.token_reserves,
            timestamp: clock.unix_timestamp,
        });

        Ok(())
    }

    pub fn sell(ctx: Context<Sell>, token_amount: u64, min_sol_out: u64) -> Result<()> {
        require!(token_amount > 0, LuxFactoryError::InsufficientTokens);

        let curve = &mut ctx.accounts.token_curve;
        require!(!curve.graduated, LuxFactoryError::TokenAlreadyGraduated);

        let fee_bps = ctx.accounts.factory.fee_bps;

        let numerator = (curve.virtual_sol_reserves as u128)
            .checked_mul(token_amount as u128)
            .ok_or(LuxFactoryError::MathOverflow)?;
        let denominator = (curve.token_reserves as u128)
            .checked_add(token_amount as u128)
            .ok_or(LuxFactoryError::MathOverflow)?;
        let gross_sol_output = numerator
            .checked_div(denominator)
            .ok_or(LuxFactoryError::MathOverflow)? as u64;

        let fee = (gross_sol_output as u128)
            .checked_mul(fee_bps as u128)
            .ok_or(LuxFactoryError::MathOverflow)?
            .checked_div(10_000)
            .ok_or(LuxFactoryError::MathOverflow)? as u64;
        let sol_output = gross_sol_output
            .checked_sub(fee)
            .ok_or(LuxFactoryError::MathOverflow)?;

        require!(sol_output >= min_sol_out, LuxFactoryError::SlippageExceeded);
        require!(
            sol_output <= curve.real_sol_reserves,
            LuxFactoryError::InsufficientSol
        );

        token::burn(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Burn {
                    mint: ctx.accounts.mint.to_account_info(),
                    from: ctx.accounts.seller_token_account.to_account_info(),
                    authority: ctx.accounts.seller.to_account_info(),
                },
            ),
            token_amount,
        )?;

        curve.virtual_sol_reserves = curve
            .virtual_sol_reserves
            .checked_sub(gross_sol_output)
            .ok_or(LuxFactoryError::MathOverflow)?;
        curve.real_sol_reserves = curve
            .real_sol_reserves
            .checked_sub(sol_output)
            .ok_or(LuxFactoryError::MathOverflow)?;
        curve.token_reserves = curve
            .token_reserves
            .checked_add(token_amount)
            .ok_or(LuxFactoryError::MathOverflow)?;

        let curve_info = ctx.accounts.token_curve.to_account_info();
        let seller_info = ctx.accounts.seller.to_account_info();
        **curve_info.try_borrow_mut_lamports()? =
            curve_info
                .lamports()
                .checked_sub(sol_output)
                .ok_or(LuxFactoryError::InsufficientSol)?;
        **seller_info.try_borrow_mut_lamports()? =
            seller_info
                .lamports()
                .checked_add(sol_output)
                .ok_or(LuxFactoryError::MathOverflow)?;

        let clock = Clock::get()?;
        emit!(TradeExecuted {
            mint: ctx.accounts.token_curve.mint,
            trader: ctx.accounts.seller.key(),
            is_buy: false,
            sol_amount: sol_output,
            token_amount,
            new_sol_reserves: ctx.accounts.token_curve.virtual_sol_reserves,
            new_token_reserves: ctx.accounts.token_curve.token_reserves,
            timestamp: clock.unix_timestamp,
        });

        Ok(())
    }

    pub fn graduate(ctx: Context<Graduate>) -> Result<()> {
        let curve = &ctx.accounts.token_curve;
        require!(curve.graduated, LuxFactoryError::TokenNotGraduated);

        let clock = Clock::get()?;
        emit!(GraduationCompleted {
            mint: curve.mint,
            sol_reserves: curve.real_sol_reserves,
            token_reserves: curve.token_reserves,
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
        space = 8 + Factory::SIZE,
        seeds = [SEED_FACTORY],
        bump,
    )]
    pub factory: Account<'info, Factory>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CreateToken<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,

    #[account(
        mut,
        seeds = [SEED_FACTORY],
        bump = factory.bump,
    )]
    pub factory: Account<'info, Factory>,

    #[account(
        init,
        payer = creator,
        mint::decimals = TOKEN_DECIMALS,
        mint::authority = token_curve,
    )]
    pub mint: Account<'info, Mint>,

    #[account(
        init,
        payer = creator,
        space = 8 + TokenCurve::SIZE,
        seeds = [SEED_CURVE, mint.key().as_ref()],
        bump,
    )]
    pub token_curve: Account<'info, TokenCurve>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Buy<'info> {
    #[account(mut)]
    pub buyer: Signer<'info>,

    #[account(seeds = [SEED_FACTORY], bump = factory.bump)]
    pub factory: Account<'info, Factory>,

    #[account(
        mut,
        seeds = [SEED_CURVE, token_curve.mint.as_ref()],
        bump = token_curve.bump,
    )]
    pub token_curve: Account<'info, TokenCurve>,

    #[account(mut, address = token_curve.mint)]
    pub mint: Account<'info, Mint>,

    #[account(
        mut,
        constraint = buyer_token_account.mint == token_curve.mint,
        constraint = buyer_token_account.owner == buyer.key(),
    )]
    pub buyer_token_account: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Sell<'info> {
    #[account(mut)]
    pub seller: Signer<'info>,

    #[account(seeds = [SEED_FACTORY], bump = factory.bump)]
    pub factory: Account<'info, Factory>,

    #[account(
        mut,
        seeds = [SEED_CURVE, token_curve.mint.as_ref()],
        bump = token_curve.bump,
    )]
    pub token_curve: Account<'info, TokenCurve>,

    #[account(mut, address = token_curve.mint)]
    pub mint: Account<'info, Mint>,

    #[account(
        mut,
        constraint = seller_token_account.mint == token_curve.mint,
        constraint = seller_token_account.owner == seller.key(),
    )]
    pub seller_token_account: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Graduate<'info> {
    pub caller: Signer<'info>,

    #[account(
        seeds = [SEED_CURVE, token_curve.mint.as_ref()],
        bump = token_curve.bump,
    )]
    pub token_curve: Account<'info, TokenCurve>,
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

#[account]
pub struct Factory {
    pub authority: Pubkey,
    pub total_tokens_created: u64,
    pub graduation_threshold: u64,
    pub curve_k: u64,
    pub fee_bps: u16,
    pub protocol_fee_recipient: Pubkey,
    pub bump: u8,
}

impl Factory {
    pub const SIZE: usize = 32 + 8 + 8 + 8 + 2 + 32 + 1; // 91
}

#[account]
pub struct TokenCurve {
    pub mint: Pubkey,
    pub creator: Pubkey,
    pub virtual_sol_reserves: u64,
    pub real_sol_reserves: u64,
    pub token_reserves: u64,
    pub total_supply: u64,
    pub graduated: bool,
    pub created_at: i64,
    pub curve_k: u64,
    pub perps_enabled: bool,
    pub vault_deposit: u64,
    pub bump: u8,
}

impl TokenCurve {
    pub const SIZE: usize = 32 + 32 + 8 + 8 + 8 + 8 + 1 + 8 + 8 + 1 + 8 + 1; // 123
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

#[event]
pub struct TokenCreated {
    pub mint: Pubkey,
    pub creator: Pubkey,
    pub name: String,
    pub symbol: String,
    pub perps_enabled: bool,
    pub vault_deposit: u64,
    pub timestamp: i64,
}

#[event]
pub struct TradeExecuted {
    pub mint: Pubkey,
    pub trader: Pubkey,
    pub is_buy: bool,
    pub sol_amount: u64,
    pub token_amount: u64,
    pub new_sol_reserves: u64,
    pub new_token_reserves: u64,
    pub timestamp: i64,
}

#[event]
pub struct GraduationCompleted {
    pub mint: Pubkey,
    pub sol_reserves: u64,
    pub token_reserves: u64,
    pub timestamp: i64,
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

#[error_code]
pub enum LuxFactoryError {
    #[msg("Invalid authority")]
    InvalidAuthority,
    #[msg("Token has already graduated")]
    TokenAlreadyGraduated,
    #[msg("Token has not graduated yet")]
    TokenNotGraduated,
    #[msg("Insufficient SOL")]
    InsufficientSol,
    #[msg("Insufficient tokens")]
    InsufficientTokens,
    #[msg("Slippage tolerance exceeded")]
    SlippageExceeded,
    #[msg("Math overflow")]
    MathOverflow,
    #[msg("Invalid fee configuration")]
    InvalidFee,
    #[msg("Minimum vault deposit is 1 SOL when perps are enabled")]
    InsufficientVaultDeposit,
}
