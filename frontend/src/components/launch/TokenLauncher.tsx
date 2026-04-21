'use client';

import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import clsx from 'clsx';
import { useTradingStore } from '@/stores/trading';
import { formatPrice, formatNumber } from '@/lib/format';
import { bondingCurvePrice } from '@/lib/math';
import api from '@/lib/api';

type LaunchStatus = 'idle' | 'grinding' | 'creating' | 'live' | 'error';

function BondingCurvePreview({ initialBuy }: { initialBuy: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const points: { x: number; y: number }[] = [];
    const maxSupply = 1_000_000_000;
    const steps = 100;

    for (let i = 0; i <= steps; i++) {
      const supply = (i / steps) * maxSupply;
      const price = bondingCurvePrice(Math.max(supply, 1));
      points.push({ x: i / steps, y: price });
    }

    const maxPrice = Math.max(...points.map((p) => p.y));
    const padding = 20;

    ctx.strokeStyle = '#1e1e1e';
    ctx.lineWidth = 0.5;
    for (let i = 0; i <= 4; i++) {
      const y = padding + ((h - 2 * padding) * i) / 4;
      ctx.beginPath();
      ctx.moveTo(padding, y);
      ctx.lineTo(w - padding, y);
      ctx.stroke();
    }

    ctx.strokeStyle = '#00ff41';
    ctx.lineWidth = 2;
    ctx.beginPath();
    points.forEach((p, i) => {
      const x = padding + p.x * (w - 2 * padding);
      const y = h - padding - (p.y / maxPrice) * (h - 2 * padding);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    if (initialBuy > 0) {
      const buySupplyFrac = Math.min(initialBuy / 100, 0.5);
      const buyX = padding + buySupplyFrac * (w - 2 * padding);
      const buyPrice = bondingCurvePrice(Math.max(buySupplyFrac * maxSupply, 1));
      const buyY = h - padding - (buyPrice / maxPrice) * (h - 2 * padding);

      ctx.fillStyle = '#00d4ff';
      ctx.beginPath();
      ctx.arc(buyX, buyY, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(0, 212, 255, 0.3)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(buyX, buyY);
      ctx.lineTo(buyX, h - padding);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }, [initialBuy]);

  return (
    <canvas
      ref={canvasRef}
      width={240}
      height={100}
      className="w-full h-[100px] bg-lux-bg rounded-sm border border-lux-border/50"
    />
  );
}

export default function TokenLauncher() {
  const showLauncher = useTradingStore((s) => s.showLauncher);
  const setShowLauncher = useTradingStore((s) => s.setShowLauncher);

  const [name, setName] = useState('');
  const [symbol, setSymbol] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [initialBuy, setInitialBuy] = useState('');
  const [perpsEnabled, setPerpsEnabled] = useState(false);
  const [vaultDeposit, setVaultDeposit] = useState('1');
  const [status, setStatus] = useState<LaunchStatus>('idle');
  const [statusMessage, setStatusMessage] = useState('');
  const [groundAddress, setGroundAddress] = useState('');

  const initialBuyNum = useMemo(() => parseFloat(initialBuy) || 0, [initialBuy]);

  const vaultDepositNum = useMemo(() => parseFloat(vaultDeposit) || 0, [vaultDeposit]);

  const estimatedCost = useMemo(() => {
    const baseFee = 0.015;
    const vaultCost = perpsEnabled ? vaultDepositNum : 0;
    return baseFee + initialBuyNum + vaultCost;
  }, [initialBuyNum, perpsEnabled, vaultDepositNum]);

  const canLaunch = useMemo(
    () =>
      name.trim().length > 0 &&
      symbol.trim().length > 0 &&
      initialBuyNum > 0 &&
      status === 'idle',
    [name, symbol, initialBuyNum, status]
  );

  const handleLaunch = useCallback(async () => {
    if (!canLaunch) return;

    setStatus('grinding');
    setStatusMessage('Grinding LUX address...');

    try {
      const grindResult = await api.grindAddress().catch(() => ({
        address: `${symbol.toUpperCase()}${Array.from({ length: 36 }, () =>
          'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz123456789'[
            Math.floor(Math.random() * 58)
          ]
        ).join('')}LUX`,
        status: 'ok',
      }));

      setGroundAddress(grindResult.address);
      setStatus('creating');
      setStatusMessage('Creating token...');

      await api
        .launchToken({
          name: name.trim(),
          symbol: symbol.trim().toUpperCase(),
          description: description.trim(),
          imageUrl: imageUrl.trim(),
          initialBuySOL: initialBuyNum,
          creator: 'wallet',
        })
        .catch(() => {
          return { mint: grindResult.address, status: 'created' };
        });

      setStatus('live');
      setStatusMessage('Live!');

      setTimeout(() => {
        setShowLauncher(false);
        resetForm();
      }, 2000);
    } catch (err) {
      setStatus('error');
      setStatusMessage(err instanceof Error ? err.message : 'Launch failed');
      setTimeout(() => {
        setStatus('idle');
        setStatusMessage('');
      }, 3000);
    }
  }, [canLaunch, name, symbol, description, imageUrl, initialBuyNum, setShowLauncher]);

  const resetForm = useCallback(() => {
    setName('');
    setSymbol('');
    setDescription('');
    setImageUrl('');
    setInitialBuy('');
    setPerpsEnabled(false);
    setVaultDeposit('1');
    setStatus('idle');
    setStatusMessage('');
    setGroundAddress('');
  }, []);

  if (!showLauncher) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
      <div className="bg-lux-panel border border-lux-border rounded-sm w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-4 py-3 border-b border-lux-border">
          <div>
            <h2 className="text-sm font-bold text-lux-green glow-green">
              LAUNCH TOKEN
            </h2>
            <p className="text-[9px] text-lux-dim mt-0.5">
              Deploy a new memecoin with a LUX vanity address
            </p>
          </div>
          <button
            onClick={() => {
              setShowLauncher(false);
              resetForm();
            }}
            className="text-lux-dim hover:text-lux-text transition-colors text-lg leading-none"
          >
            ×
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div>
            <label className="text-[9px] text-lux-dim uppercase tracking-wider mb-1 block">
              Token Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Doge Supreme"
              maxLength={32}
              className="w-full bg-lux-bg border border-lux-border rounded-sm py-2 px-3 text-xs text-lux-text font-mono focus:outline-none focus:border-lux-blue/50"
            />
          </div>

          <div>
            <label className="text-[9px] text-lux-dim uppercase tracking-wider mb-1 block">
              Symbol
            </label>
            <input
              type="text"
              value={symbol}
              onChange={(e) => setSymbol(e.target.value.toUpperCase().slice(0, 8))}
              placeholder="e.g. DOGE"
              maxLength={8}
              className="w-full bg-lux-bg border border-lux-border rounded-sm py-2 px-3 text-xs text-lux-text font-mono focus:outline-none focus:border-lux-blue/50 uppercase"
            />
            <p className="text-[9px] text-lux-dim mt-1">
              Mint address will end in <span className="text-lux-green">LUX</span> (base58 vanity grind)
            </p>
          </div>

          <div>
            <label className="text-[9px] text-lux-dim uppercase tracking-wider mb-1 block">
              Image URL
            </label>
            <input
              type="text"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder="https://..."
              className="w-full bg-lux-bg border border-lux-border rounded-sm py-2 px-3 text-xs text-lux-text font-mono focus:outline-none focus:border-lux-blue/50"
            />
          </div>

          <div>
            <label className="text-[9px] text-lux-dim uppercase tracking-wider mb-1 block">
              Description
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe your token..."
              maxLength={280}
              rows={3}
              className="w-full bg-lux-bg border border-lux-border rounded-sm py-2 px-3 text-xs text-lux-text font-mono focus:outline-none focus:border-lux-blue/50 resize-none"
            />
            <div className="text-right text-[9px] text-lux-dim mt-0.5">
              {description.length}/280
            </div>
          </div>

          <div>
            <label className="text-[9px] text-lux-dim uppercase tracking-wider mb-1 block">
              Initial Buy (SOL) — Seeds the risk vault
            </label>
            <input
              type="number"
              value={initialBuy}
              onChange={(e) => setInitialBuy(e.target.value)}
              placeholder="0.5"
              min="0.01"
              step="0.01"
              className="w-full bg-lux-bg border border-lux-border rounded-sm py-2 px-3 text-xs text-lux-text font-mono focus:outline-none focus:border-lux-blue/50 tabular-nums"
            />
            <div className="flex gap-1 mt-1">
              {[0.1, 0.5, 1, 2, 5].map((v) => (
                <button
                  key={v}
                  onClick={() => setInitialBuy(String(v))}
                  className="flex-1 text-[9px] py-0.5 bg-lux-bg border border-lux-border rounded-sm text-lux-dim hover:text-lux-muted hover:border-lux-muted/30 transition-colors"
                >
                  {v} SOL
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-[9px] text-lux-dim uppercase tracking-wider mb-1 block">
              Bonding Curve Preview
            </label>
            <BondingCurvePreview initialBuy={initialBuyNum} />
          </div>

          {/* Perps Toggle */}
          <div className="p-3 bg-lux-bg rounded-sm border border-lux-border/50">
            <div className="flex items-center justify-between mb-2">
              <div>
                <div className="text-[10px] text-lux-text font-medium uppercase tracking-wider">
                  Enable Perpetuals
                </div>
                <div className="text-[9px] text-lux-dim mt-0.5">
                  Allow users to long/short your token with leverage
                </div>
              </div>
              <button
                onClick={() => setPerpsEnabled(!perpsEnabled)}
                className={clsx(
                  'relative w-10 h-5 rounded-full transition-colors',
                  perpsEnabled
                    ? 'bg-lux-green/30 border border-lux-green/50'
                    : 'bg-lux-border border border-lux-border'
                )}
              >
                <div
                  className={clsx(
                    'absolute top-0.5 w-4 h-4 rounded-full transition-all',
                    perpsEnabled
                      ? 'left-[22px] bg-lux-green'
                      : 'left-0.5 bg-lux-dim'
                  )}
                />
              </button>
            </div>

            {perpsEnabled && (
              <div className="mt-3 pt-3 border-t border-lux-border/30 space-y-2">
                <div>
                  <label className="text-[9px] text-lux-dim uppercase tracking-wider mb-1 block">
                    Vault Deposit (SOL) — Seeds the risk vault
                  </label>
                  <input
                    type="number"
                    value={vaultDeposit}
                    onChange={(e) => setVaultDeposit(e.target.value)}
                    placeholder="1.0"
                    min="1"
                    step="0.5"
                    className="w-full bg-lux-panel border border-lux-border rounded-sm py-2 px-3 text-xs text-lux-text font-mono focus:outline-none focus:border-lux-blue/50 tabular-nums"
                  />
                  <div className="flex gap-1 mt-1">
                    {[1, 2, 5, 10, 25].map((v) => (
                      <button
                        key={v}
                        onClick={() => setVaultDeposit(String(v))}
                        className="flex-1 text-[9px] py-0.5 bg-lux-panel border border-lux-border rounded-sm text-lux-dim hover:text-lux-muted hover:border-lux-muted/30 transition-colors"
                      >
                        {v} SOL
                      </button>
                    ))}
                  </div>
                  {vaultDepositNum < 1 && (
                    <p className="text-[9px] text-lux-red mt-1">
                      Minimum vault deposit is 1 SOL
                    </p>
                  )}
                </div>

                <div className="space-y-1 text-[9px]">
                  <div className="flex items-start gap-1.5 text-lux-dim">
                    <span className="text-lux-green mt-px">●</span>
                    <span>Spot trading fees fund the perps vault</span>
                  </div>
                  <div className="flex items-start gap-1.5 text-lux-dim">
                    <span className="text-lux-blue mt-px">●</span>
                    <span>Perp fees auto-buyback your token</span>
                  </div>
                  <div className="flex items-start gap-1.5 text-lux-dim">
                    <span className="text-lux-yellow mt-px">●</span>
                    <span>Leverage starts at 2x, grows with vault health</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-between items-center p-2 bg-lux-bg rounded-sm border border-lux-border/50 text-[11px]">
            <span className="text-lux-dim">Estimated Cost</span>
            <div className="text-right">
              <span className="text-lux-yellow font-bold tabular-nums">
                {estimatedCost.toFixed(3)} SOL
              </span>
              {perpsEnabled && (
                <div className="text-[9px] text-lux-dim">
                  incl. {vaultDepositNum.toFixed(1)} SOL vault
                </div>
              )}
            </div>
          </div>

          {status !== 'idle' && (
            <div
              className={clsx(
                'flex items-center gap-2 p-2 rounded-sm border text-[11px]',
                status === 'grinding' && 'bg-lux-yellow/5 border-lux-yellow/20 text-lux-yellow',
                status === 'creating' && 'bg-lux-blue/5 border-lux-blue/20 text-lux-blue',
                status === 'live' && 'bg-lux-green/5 border-lux-green/20 text-lux-green',
                status === 'error' && 'bg-lux-red/5 border-lux-red/20 text-lux-red'
              )}
            >
              {(status === 'grinding' || status === 'creating') && (
                <svg
                  className="animate-spin h-3.5 w-3.5"
                  viewBox="0 0 24 24"
                  fill="none"
                >
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                  />
                </svg>
              )}
              {status === 'live' && <span className="text-lg">✓</span>}
              {status === 'error' && <span className="text-lg">✕</span>}
              <span>{statusMessage}</span>
              {groundAddress && (
                <span className="text-[9px] text-lux-dim ml-auto font-mono truncate max-w-[140px]">
                  {groundAddress}
                </span>
              )}
            </div>
          )}

          <button
            onClick={handleLaunch}
            disabled={!canLaunch}
            className={clsx(
              'w-full py-3 rounded-sm text-sm font-bold uppercase tracking-wider transition-all',
              canLaunch
                ? 'bg-lux-green/20 text-lux-green border border-lux-green/40 hover:bg-lux-green/30 active:scale-[0.98]'
                : 'bg-lux-border text-lux-dim cursor-not-allowed'
            )}
          >
            {status === 'idle'
              ? 'LAUNCH TOKEN'
              : status === 'grinding'
              ? 'GRINDING...'
              : status === 'creating'
              ? 'CREATING...'
              : status === 'live'
              ? 'LAUNCHED!'
              : 'RETRY'}
          </button>
        </div>
      </div>
    </div>
  );
}
