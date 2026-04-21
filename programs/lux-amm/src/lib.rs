use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Burn, Mint, MintTo, Token, TokenAccount, Transfer};

declare_id!("Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS");

#[allow(dead_code)]
const PRECISION: u128 = 1_000_000_000;
const TOTAL_FEE_BPS: u16 = 100;
const BUYBACK_FEE_BPS: u16 = 30;
const VAULT_FEE_BPS: u16 = 30;
const CREATOR_FEE_BPS: u16 = 20;
const PROTOCOL_FEE_BPS: u16 = 20;
const SEED_AMM_CONFIG: &[u8] = b"amm_config";
const SEED_POOL: &[u8] = b"pool";
const SEED_LP_MINT: &[u8] = b"lp_mint";
const SEED_POOL_VAULT: &[u8] = b"pool_vault";
const MIN_LIQUIDITY: u64 = 1_000;

fn isqrt(n: u128) -> u64 {
    if n == 0 {
        return 0;
    }
    let mut x = n;
    let mut y = (x + 1) / 2;
    while y < x {
        x = y;
        y = (x + n / x) / 2;
    }
    x as u64
}

fn split_fee(total_fee: u64) -> Result<(u64, u64, u64, u64)> {
    let buyback = (total_fee as u128)
        .checked_mul(BUYBACK_FEE_BPS as u128)
        .ok_or(LuxAmmError::MathOverflow)?
        .checked_div(TOTAL_FEE_BPS as u128)
        .ok_or(LuxAmmError::MathOverflow)? as u64;
    let vault = (total_fee as u128)
        .checked_mul(VAULT_FEE_BPS as u128)
        .ok_or(LuxAmmError::MathOverflow)?
        .checked_div(TOTAL_FEE_BPS as u128)
        .ok_or(LuxAmmError::MathOverflow)? as u64;
    let creator = (total_fee as u128)
        .checked_mul(CREATOR_FEE_BPS as u128)
        .ok_or(LuxAmmError::MathOverflow)?
        .checked_div(TOTAL_FEE_BPS as u128)
        .ok_or(LuxAmmError::MathOverflow)? as u64;
    let protocol = total_fee
        .checked_sub(buyback)
        .ok_or(LuxAmmError::MathOverflow)?
        .checked_sub(vault)
        .ok_or(LuxAmmError::MathOverflow)?
        .checked_sub(creator)
        .ok_or(LuxAmmError::MathOverflow)?;
    Ok((buyback, vault, creator, protocol))
}

#[program]
pub mod lux_amm {
    use super::*;

    pub fn initialize(ctx: Context<Initialize>) -> Result<()> {
        let config = &mut ctx.accounts.amm_config;
        config.authority = ctx.accounts.authority.key();
        config.protocol_fee_recipient = ctx.accounts.authority.key();
        config.total_pools = 0;
        config.bump = ctx.bumps.amm_config;
        Ok(())
    }

    pub fn create_pool(
        ctx: Context<CreatePool>,
        initial_token_amount: u64,
        initial_sol_amount: u64,
    ) -> Result<()> {
        require!(initial_token_amount > 0, LuxAmmError::ZeroAmount);
        require!(initial_sol_amount > 0, LuxAmmError::ZeroAmount);

        let product = (initial_token_amount as u128)
            .checked_mul(initial_sol_amount as u128)
            .ok_or(LuxAmmError::MathOverflow)?;
        let total_lp = isqrt(product);
        require!(total_lp > MIN_LIQUIDITY, LuxAmmError::InsufficientLiquidity);
        let lp_to_creator = total_lp
            .checked_sub(MIN_LIQUIDITY)
            .ok_or(LuxAmmError::MathOverflow)?;

        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.creator_token_account.to_account_info(),
                    to: ctx.accounts.pool_token_vault.to_account_info(),
                    authority: ctx.accounts.creator.to_account_info(),
                },
            ),
            initial_token_amount,
        )?;

        anchor_lang::system_program::transfer(
            CpiContext::new(
                ctx.accounts.system_program.to_account_info(),
                anchor_lang::system_program::Transfer {
                    from: ctx.accounts.creator.to_account_info(),
                    to: ctx.accounts.pool.to_account_info(),
                },
            ),
            initial_sol_amount,
        )?;

        let token_mint_key = ctx.accounts.token_mint.key();
        let pool_seeds: &[&[u8]] = &[SEED_POOL, token_mint_key.as_ref(), &[ctx.bumps.pool]];
        let pool_signer = &[pool_seeds];

        token::mint_to(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                MintTo {
                    mint: ctx.accounts.lp_mint.to_account_info(),
                    to: ctx.accounts.creator_lp_account.to_account_info(),
                    authority: ctx.accounts.pool.to_account_info(),
                },
                pool_signer,
            ),
            lp_to_creator,
        )?;

        let pool = &mut ctx.accounts.pool;
        pool.token_mint = ctx.accounts.token_mint.key();
        pool.creator = ctx.accounts.creator.key();
        pool.token_reserve = initial_token_amount;
        pool.sol_reserve = initial_sol_amount;
        pool.lp_mint = ctx.accounts.lp_mint.key();
        pool.total_lp_supply = total_lp;
        pool.cumulative_volume = 0;
        pool.buyback_accrued = 0;
        pool.vault_fee_accrued = 0;
        pool.creator_fee_accrued = 0;
        pool.protocol_fee_accrued = 0;
        pool.created_at = Clock::get()?.unix_timestamp;
        pool.bump = ctx.bumps.pool;

        let config = &mut ctx.accounts.amm_config;
        config.total_pools = config
            .total_pools
            .checked_add(1)
            .ok_or(LuxAmmError::MathOverflow)?;

        emit!(PoolCreated {
            token_mint: ctx.accounts.token_mint.key(),
            creator: ctx.accounts.creator.key(),
            initial_token: initial_token_amount,
            initial_sol: initial_sol_amount,
            timestamp: Clock::get()?.unix_timestamp,
        });

        Ok(())
    }

    pub fn swap_sol_for_token(
        ctx: Context<SwapSolForToken>,
        sol_in: u64,
        min_token_out: u64,
    ) -> Result<()> {
        require!(sol_in > 0, LuxAmmError::ZeroAmount);

        let fee = (sol_in as u128)
            .checked_mul(TOTAL_FEE_BPS as u128)
            .ok_or(LuxAmmError::MathOverflow)?
            .checked_div(10_000)
            .ok_or(LuxAmmError::MathOverflow)? as u64;
        let net_sol = sol_in
            .checked_sub(fee)
            .ok_or(LuxAmmError::MathOverflow)?;

        let pool = &ctx.accounts.pool;
        let numerator = (pool.token_reserve as u128)
            .checked_mul(net_sol as u128)
            .ok_or(LuxAmmError::MathOverflow)?;
        let denominator = (pool.sol_reserve as u128)
            .checked_add(net_sol as u128)
            .ok_or(LuxAmmError::MathOverflow)?;
        let output_tokens = numerator
            .checked_div(denominator)
            .ok_or(LuxAmmError::MathOverflow)? as u64;

        require!(output_tokens >= min_token_out, LuxAmmError::SlippageExceeded);
        require!(output_tokens > 0, LuxAmmError::ZeroAmount);

        anchor_lang::system_program::transfer(
            CpiContext::new(
                ctx.accounts.system_program.to_account_info(),
                anchor_lang::system_program::Transfer {
                    from: ctx.accounts.trader.to_account_info(),
                    to: ctx.accounts.pool.to_account_info(),
                },
            ),
            sol_in,
        )?;

        let token_mint_key = ctx.accounts.pool.token_mint;
        let pool_bump = ctx.accounts.pool.bump;
        let pool_seeds: &[&[u8]] = &[SEED_POOL, token_mint_key.as_ref(), &[pool_bump]];
        let pool_signer = &[pool_seeds];

        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.pool_token_vault.to_account_info(),
                    to: ctx.accounts.trader_token_account.to_account_info(),
                    authority: ctx.accounts.pool.to_account_info(),
                },
                pool_signer,
            ),
            output_tokens,
        )?;

        let (fb, fv, fc, fp) = split_fee(fee)?;
        let pool = &mut ctx.accounts.pool;
        pool.sol_reserve = pool
            .sol_reserve
            .checked_add(net_sol)
            .ok_or(LuxAmmError::MathOverflow)?;
        pool.token_reserve = pool
            .token_reserve
            .checked_sub(output_tokens)
            .ok_or(LuxAmmError::MathOverflow)?;
        pool.cumulative_volume = pool
            .cumulative_volume
            .checked_add(sol_in as u128)
            .ok_or(LuxAmmError::MathOverflow)?;
        pool.buyback_accrued = pool
            .buyback_accrued
            .checked_add(fb)
            .ok_or(LuxAmmError::MathOverflow)?;
        pool.vault_fee_accrued = pool
            .vault_fee_accrued
            .checked_add(fv)
            .ok_or(LuxAmmError::MathOverflow)?;
        pool.creator_fee_accrued = pool
            .creator_fee_accrued
            .checked_add(fc)
            .ok_or(LuxAmmError::MathOverflow)?;
        pool.protocol_fee_accrued = pool
            .protocol_fee_accrued
            .checked_add(fp)
            .ok_or(LuxAmmError::MathOverflow)?;

        let pool_key = pool.key();
        let final_sol = pool.sol_reserve;
        let final_tok = pool.token_reserve;

        let clock = Clock::get()?;
        emit!(SwapExecuted {
            pool: pool_key,
            trader: ctx.accounts.trader.key(),
            sol_amount: sol_in,
            token_amount: output_tokens,
            is_buy: true,
            fee,
            new_sol_reserve: final_sol,
            new_token_reserve: final_tok,
            timestamp: clock.unix_timestamp,
        });

        Ok(())
    }

    pub fn swap_token_for_sol(
        ctx: Context<SwapTokenForSol>,
        token_in: u64,
        min_sol_out: u64,
    ) -> Result<()> {
        require!(token_in > 0, LuxAmmError::ZeroAmount);

        let pool = &ctx.accounts.pool;
        let numerator = (pool.sol_reserve as u128)
            .checked_mul(token_in as u128)
            .ok_or(LuxAmmError::MathOverflow)?;
        let denominator = (pool.token_reserve as u128)
            .checked_add(token_in as u128)
            .ok_or(LuxAmmError::MathOverflow)?;
        let gross_sol_out = numerator
            .checked_div(denominator)
            .ok_or(LuxAmmError::MathOverflow)? as u64;

        let fee = (gross_sol_out as u128)
            .checked_mul(TOTAL_FEE_BPS as u128)
            .ok_or(LuxAmmError::MathOverflow)?
            .checked_div(10_000)
            .ok_or(LuxAmmError::MathOverflow)? as u64;
        let net_sol_out = gross_sol_out
            .checked_sub(fee)
            .ok_or(LuxAmmError::MathOverflow)?;

        require!(net_sol_out >= min_sol_out, LuxAmmError::SlippageExceeded);
        require!(net_sol_out > 0, LuxAmmError::ZeroAmount);

        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.trader_token_account.to_account_info(),
                    to: ctx.accounts.pool_token_vault.to_account_info(),
                    authority: ctx.accounts.trader.to_account_info(),
                },
            ),
            token_in,
        )?;

        let (fb, fv, fc, fp) = split_fee(fee)?;
        let pool = &mut ctx.accounts.pool;
        pool.token_reserve = pool
            .token_reserve
            .checked_add(token_in)
            .ok_or(LuxAmmError::MathOverflow)?;
        pool.sol_reserve = pool
            .sol_reserve
            .checked_sub(gross_sol_out)
            .ok_or(LuxAmmError::MathOverflow)?;
        pool.cumulative_volume = pool
            .cumulative_volume
            .checked_add(gross_sol_out as u128)
            .ok_or(LuxAmmError::MathOverflow)?;
        pool.buyback_accrued = pool
            .buyback_accrued
            .checked_add(fb)
            .ok_or(LuxAmmError::MathOverflow)?;
        pool.vault_fee_accrued = pool
            .vault_fee_accrued
            .checked_add(fv)
            .ok_or(LuxAmmError::MathOverflow)?;
        pool.creator_fee_accrued = pool
            .creator_fee_accrued
            .checked_add(fc)
            .ok_or(LuxAmmError::MathOverflow)?;
        pool.protocol_fee_accrued = pool
            .protocol_fee_accrued
            .checked_add(fp)
            .ok_or(LuxAmmError::MathOverflow)?;

        let pool_key = pool.key();
        let final_sol = pool.sol_reserve;
        let final_tok = pool.token_reserve;

        let pool_info = ctx.accounts.pool.to_account_info();
        let trader_info = ctx.accounts.trader.to_account_info();
        **pool_info.try_borrow_mut_lamports()? = pool_info
            .lamports()
            .checked_sub(net_sol_out)
            .ok_or(LuxAmmError::InsufficientLiquidity)?;
        **trader_info.try_borrow_mut_lamports()? = trader_info
            .lamports()
            .checked_add(net_sol_out)
            .ok_or(LuxAmmError::MathOverflow)?;

        let clock = Clock::get()?;
        emit!(SwapExecuted {
            pool: pool_key,
            trader: ctx.accounts.trader.key(),
            sol_amount: net_sol_out,
            token_amount: token_in,
            is_buy: false,
            fee,
            new_sol_reserve: final_sol,
            new_token_reserve: final_tok,
            timestamp: clock.unix_timestamp,
        });

        Ok(())
    }

    pub fn add_liquidity(
        ctx: Context<AddLiquidity>,
        token_max: u64,
        sol_amount: u64,
        min_lp_out: u64,
    ) -> Result<()> {
        require!(sol_amount > 0, LuxAmmError::ZeroAmount);

        let pool = &ctx.accounts.pool;
        let token_needed = (sol_amount as u128)
            .checked_mul(pool.token_reserve as u128)
            .ok_or(LuxAmmError::MathOverflow)?
            .checked_div(pool.sol_reserve as u128)
            .ok_or(LuxAmmError::MathOverflow)? as u64;

        require!(token_needed <= token_max, LuxAmmError::SlippageExceeded);

        let lp_to_mint = (sol_amount as u128)
            .checked_mul(pool.total_lp_supply as u128)
            .ok_or(LuxAmmError::MathOverflow)?
            .checked_div(pool.sol_reserve as u128)
            .ok_or(LuxAmmError::MathOverflow)? as u64;

        require!(lp_to_mint >= min_lp_out, LuxAmmError::SlippageExceeded);
        require!(lp_to_mint > 0, LuxAmmError::ZeroAmount);

        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.provider_token_account.to_account_info(),
                    to: ctx.accounts.pool_token_vault.to_account_info(),
                    authority: ctx.accounts.provider.to_account_info(),
                },
            ),
            token_needed,
        )?;

        anchor_lang::system_program::transfer(
            CpiContext::new(
                ctx.accounts.system_program.to_account_info(),
                anchor_lang::system_program::Transfer {
                    from: ctx.accounts.provider.to_account_info(),
                    to: ctx.accounts.pool.to_account_info(),
                },
            ),
            sol_amount,
        )?;

        let token_mint_key = ctx.accounts.pool.token_mint;
        let pool_bump = ctx.accounts.pool.bump;
        let pool_seeds: &[&[u8]] = &[SEED_POOL, token_mint_key.as_ref(), &[pool_bump]];
        let pool_signer = &[pool_seeds];

        token::mint_to(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                MintTo {
                    mint: ctx.accounts.lp_mint.to_account_info(),
                    to: ctx.accounts.provider_lp_account.to_account_info(),
                    authority: ctx.accounts.pool.to_account_info(),
                },
                pool_signer,
            ),
            lp_to_mint,
        )?;

        let pool = &mut ctx.accounts.pool;
        pool.token_reserve = pool
            .token_reserve
            .checked_add(token_needed)
            .ok_or(LuxAmmError::MathOverflow)?;
        pool.sol_reserve = pool
            .sol_reserve
            .checked_add(sol_amount)
            .ok_or(LuxAmmError::MathOverflow)?;
        pool.total_lp_supply = pool
            .total_lp_supply
            .checked_add(lp_to_mint)
            .ok_or(LuxAmmError::MathOverflow)?;

        let pool_key = pool.key();
        let clock = Clock::get()?;
        emit!(LiquidityAdded {
            pool: pool_key,
            provider: ctx.accounts.provider.key(),
            sol_amount,
            token_amount: token_needed,
            lp_minted: lp_to_mint,
            timestamp: clock.unix_timestamp,
        });

        Ok(())
    }

    pub fn remove_liquidity(
        ctx: Context<RemoveLiquidity>,
        lp_amount: u64,
        min_token_out: u64,
        min_sol_out: u64,
    ) -> Result<()> {
        require!(lp_amount > 0, LuxAmmError::ZeroAmount);

        let pool = &ctx.accounts.pool;
        let token_out = (lp_amount as u128)
            .checked_mul(pool.token_reserve as u128)
            .ok_or(LuxAmmError::MathOverflow)?
            .checked_div(pool.total_lp_supply as u128)
            .ok_or(LuxAmmError::MathOverflow)? as u64;
        let sol_out = (lp_amount as u128)
            .checked_mul(pool.sol_reserve as u128)
            .ok_or(LuxAmmError::MathOverflow)?
            .checked_div(pool.total_lp_supply as u128)
            .ok_or(LuxAmmError::MathOverflow)? as u64;

        require!(token_out >= min_token_out, LuxAmmError::SlippageExceeded);
        require!(sol_out >= min_sol_out, LuxAmmError::SlippageExceeded);

        token::burn(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Burn {
                    mint: ctx.accounts.lp_mint.to_account_info(),
                    from: ctx.accounts.provider_lp_account.to_account_info(),
                    authority: ctx.accounts.provider.to_account_info(),
                },
            ),
            lp_amount,
        )?;

        let token_mint_key = ctx.accounts.pool.token_mint;
        let pool_bump = ctx.accounts.pool.bump;
        let pool_seeds: &[&[u8]] = &[SEED_POOL, token_mint_key.as_ref(), &[pool_bump]];
        let pool_signer = &[pool_seeds];

        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.pool_token_vault.to_account_info(),
                    to: ctx.accounts.provider_token_account.to_account_info(),
                    authority: ctx.accounts.pool.to_account_info(),
                },
                pool_signer,
            ),
            token_out,
        )?;

        let pool = &mut ctx.accounts.pool;
        pool.token_reserve = pool
            .token_reserve
            .checked_sub(token_out)
            .ok_or(LuxAmmError::MathOverflow)?;
        pool.sol_reserve = pool
            .sol_reserve
            .checked_sub(sol_out)
            .ok_or(LuxAmmError::MathOverflow)?;
        pool.total_lp_supply = pool
            .total_lp_supply
            .checked_sub(lp_amount)
            .ok_or(LuxAmmError::MathOverflow)?;

        let pool_info = ctx.accounts.pool.to_account_info();
        let provider_info = ctx.accounts.provider.to_account_info();
        **pool_info.try_borrow_mut_lamports()? = pool_info
            .lamports()
            .checked_sub(sol_out)
            .ok_or(LuxAmmError::InsufficientLiquidity)?;
        **provider_info.try_borrow_mut_lamports()? = provider_info
            .lamports()
            .checked_add(sol_out)
            .ok_or(LuxAmmError::MathOverflow)?;

        let clock = Clock::get()?;
        emit!(LiquidityRemoved {
            pool: ctx.accounts.pool.key(),
            provider: ctx.accounts.provider.key(),
            sol_amount: sol_out,
            token_amount: token_out,
            lp_burned: lp_amount,
            timestamp: clock.unix_timestamp,
        });

        Ok(())
    }

    pub fn collect_fees(ctx: Context<CollectFees>) -> Result<()> {
        let pool = &mut ctx.accounts.pool;
        let total_fees = pool
            .buyback_accrued
            .checked_add(pool.vault_fee_accrued)
            .ok_or(LuxAmmError::MathOverflow)?
            .checked_add(pool.creator_fee_accrued)
            .ok_or(LuxAmmError::MathOverflow)?
            .checked_add(pool.protocol_fee_accrued)
            .ok_or(LuxAmmError::MathOverflow)?;

        require!(total_fees > 0, LuxAmmError::ZeroAmount);

        pool.buyback_accrued = 0;
        pool.vault_fee_accrued = 0;
        pool.creator_fee_accrued = 0;
        pool.protocol_fee_accrued = 0;

        let pool_info = ctx.accounts.pool.to_account_info();
        let caller_info = ctx.accounts.caller.to_account_info();
        **pool_info.try_borrow_mut_lamports()? = pool_info
            .lamports()
            .checked_sub(total_fees)
            .ok_or(LuxAmmError::InsufficientLiquidity)?;
        **caller_info.try_borrow_mut_lamports()? = caller_info
            .lamports()
            .checked_add(total_fees)
            .ok_or(LuxAmmError::MathOverflow)?;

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
        space = 8 + AmmConfig::SIZE,
        seeds = [SEED_AMM_CONFIG],
        bump,
    )]
    pub amm_config: Account<'info, AmmConfig>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CreatePool<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,

    #[account(
        mut,
        seeds = [SEED_AMM_CONFIG],
        bump = amm_config.bump,
    )]
    pub amm_config: Account<'info, AmmConfig>,

    pub token_mint: Account<'info, Mint>,

    #[account(
        init,
        payer = creator,
        space = 8 + Pool::SIZE,
        seeds = [SEED_POOL, token_mint.key().as_ref()],
        bump,
    )]
    pub pool: Account<'info, Pool>,

    #[account(
        init,
        payer = creator,
        seeds = [SEED_POOL_VAULT, token_mint.key().as_ref()],
        bump,
        token::mint = token_mint,
        token::authority = pool,
    )]
    pub pool_token_vault: Account<'info, TokenAccount>,

    #[account(
        init,
        payer = creator,
        seeds = [SEED_LP_MINT, token_mint.key().as_ref()],
        bump,
        mint::decimals = 9,
        mint::authority = pool,
    )]
    pub lp_mint: Account<'info, Mint>,

    #[account(
        mut,
        constraint = creator_token_account.mint == token_mint.key(),
        constraint = creator_token_account.owner == creator.key(),
    )]
    pub creator_token_account: Account<'info, TokenAccount>,

    #[account(
        init,
        payer = creator,
        associated_token::mint = lp_mint,
        associated_token::authority = creator,
    )]
    pub creator_lp_account: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SwapSolForToken<'info> {
    #[account(mut)]
    pub trader: Signer<'info>,

    #[account(
        mut,
        seeds = [SEED_POOL, pool.token_mint.as_ref()],
        bump = pool.bump,
    )]
    pub pool: Account<'info, Pool>,

    #[account(
        mut,
        seeds = [SEED_POOL_VAULT, pool.token_mint.as_ref()],
        bump,
        constraint = pool_token_vault.owner == pool.key(),
    )]
    pub pool_token_vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        constraint = trader_token_account.mint == pool.token_mint,
        constraint = trader_token_account.owner == trader.key(),
    )]
    pub trader_token_account: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SwapTokenForSol<'info> {
    #[account(mut)]
    pub trader: Signer<'info>,

    #[account(
        mut,
        seeds = [SEED_POOL, pool.token_mint.as_ref()],
        bump = pool.bump,
    )]
    pub pool: Account<'info, Pool>,

    #[account(
        mut,
        seeds = [SEED_POOL_VAULT, pool.token_mint.as_ref()],
        bump,
        constraint = pool_token_vault.owner == pool.key(),
    )]
    pub pool_token_vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        constraint = trader_token_account.mint == pool.token_mint,
        constraint = trader_token_account.owner == trader.key(),
    )]
    pub trader_token_account: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AddLiquidity<'info> {
    #[account(mut)]
    pub provider: Signer<'info>,

    #[account(
        mut,
        seeds = [SEED_POOL, pool.token_mint.as_ref()],
        bump = pool.bump,
    )]
    pub pool: Account<'info, Pool>,

    #[account(
        mut,
        seeds = [SEED_POOL_VAULT, pool.token_mint.as_ref()],
        bump,
        constraint = pool_token_vault.owner == pool.key(),
    )]
    pub pool_token_vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        seeds = [SEED_LP_MINT, pool.token_mint.as_ref()],
        bump,
        constraint = lp_mint.key() == pool.lp_mint,
    )]
    pub lp_mint: Account<'info, Mint>,

    #[account(
        mut,
        constraint = provider_token_account.mint == pool.token_mint,
        constraint = provider_token_account.owner == provider.key(),
    )]
    pub provider_token_account: Account<'info, TokenAccount>,

    #[account(
        mut,
        constraint = provider_lp_account.mint == pool.lp_mint,
        constraint = provider_lp_account.owner == provider.key(),
    )]
    pub provider_lp_account: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RemoveLiquidity<'info> {
    #[account(mut)]
    pub provider: Signer<'info>,

    #[account(
        mut,
        seeds = [SEED_POOL, pool.token_mint.as_ref()],
        bump = pool.bump,
    )]
    pub pool: Account<'info, Pool>,

    #[account(
        mut,
        seeds = [SEED_POOL_VAULT, pool.token_mint.as_ref()],
        bump,
        constraint = pool_token_vault.owner == pool.key(),
    )]
    pub pool_token_vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        seeds = [SEED_LP_MINT, pool.token_mint.as_ref()],
        bump,
        constraint = lp_mint.key() == pool.lp_mint,
    )]
    pub lp_mint: Account<'info, Mint>,

    #[account(
        mut,
        constraint = provider_token_account.mint == pool.token_mint,
        constraint = provider_token_account.owner == provider.key(),
    )]
    pub provider_token_account: Account<'info, TokenAccount>,

    #[account(
        mut,
        constraint = provider_lp_account.mint == pool.lp_mint,
        constraint = provider_lp_account.owner == provider.key(),
    )]
    pub provider_lp_account: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CollectFees<'info> {
    #[account(
        mut,
        constraint =
            caller.key() == pool.creator ||
            caller.key() == amm_config.protocol_fee_recipient
            @ LuxAmmError::InvalidAuthority,
    )]
    pub caller: Signer<'info>,

    #[account(seeds = [SEED_AMM_CONFIG], bump = amm_config.bump)]
    pub amm_config: Account<'info, AmmConfig>,

    #[account(
        mut,
        seeds = [SEED_POOL, pool.token_mint.as_ref()],
        bump = pool.bump,
    )]
    pub pool: Account<'info, Pool>,

    pub system_program: Program<'info, System>,
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

#[account]
pub struct AmmConfig {
    pub authority: Pubkey,
    pub protocol_fee_recipient: Pubkey,
    pub total_pools: u64,
    pub bump: u8,
}

impl AmmConfig {
    pub const SIZE: usize = 32 + 32 + 8 + 1; // 73
}

#[account]
pub struct Pool {
    pub token_mint: Pubkey,
    pub creator: Pubkey,
    pub token_reserve: u64,
    pub sol_reserve: u64,
    pub lp_mint: Pubkey,
    pub total_lp_supply: u64,
    pub cumulative_volume: u128,
    pub buyback_accrued: u64,
    pub vault_fee_accrued: u64,
    pub creator_fee_accrued: u64,
    pub protocol_fee_accrued: u64,
    pub created_at: i64,
    pub bump: u8,
}

impl Pool {
    pub const SIZE: usize = 32 + 32 + 8 + 8 + 32 + 8 + 16 + 8 + 8 + 8 + 8 + 8 + 1; // 177
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

#[event]
pub struct PoolCreated {
    pub token_mint: Pubkey,
    pub creator: Pubkey,
    pub initial_token: u64,
    pub initial_sol: u64,
    pub timestamp: i64,
}

#[event]
pub struct SwapExecuted {
    pub pool: Pubkey,
    pub trader: Pubkey,
    pub sol_amount: u64,
    pub token_amount: u64,
    pub is_buy: bool,
    pub fee: u64,
    pub new_sol_reserve: u64,
    pub new_token_reserve: u64,
    pub timestamp: i64,
}

#[event]
pub struct LiquidityAdded {
    pub pool: Pubkey,
    pub provider: Pubkey,
    pub sol_amount: u64,
    pub token_amount: u64,
    pub lp_minted: u64,
    pub timestamp: i64,
}

#[event]
pub struct LiquidityRemoved {
    pub pool: Pubkey,
    pub provider: Pubkey,
    pub sol_amount: u64,
    pub token_amount: u64,
    pub lp_burned: u64,
    pub timestamp: i64,
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

#[error_code]
pub enum LuxAmmError {
    #[msg("Invalid authority")]
    InvalidAuthority,
    #[msg("Slippage tolerance exceeded")]
    SlippageExceeded,
    #[msg("Insufficient liquidity in pool")]
    InsufficientLiquidity,
    #[msg("Math overflow")]
    MathOverflow,
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("Pool already exists for this token")]
    PoolAlreadyExists,
}
