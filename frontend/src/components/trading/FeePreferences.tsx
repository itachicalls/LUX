'use client';

import { useState, useCallback, useEffect } from 'react';
import clsx from 'clsx';

interface FeePreference {
  cashback_bps: number;
  buyback_bps: number;
  creator_reward_bps: number;
}

const PRESETS: { label: string; pref: FeePreference }[] = [
  { label: 'Balanced', pref: { cashback_bps: 3334, buyback_bps: 3333, creator_reward_bps: 3333 } },
  { label: '100% Cashback', pref: { cashback_bps: 10000, buyback_bps: 0, creator_reward_bps: 0 } },
  { label: '100% Buyback', pref: { cashback_bps: 0, buyback_bps: 10000, creator_reward_bps: 0 } },
  { label: '100% Creator', pref: { cashback_bps: 0, buyback_bps: 0, creator_reward_bps: 10000 } },
  { label: 'Degen', pref: { cashback_bps: 7000, buyback_bps: 2000, creator_reward_bps: 1000 } },
  { label: 'Diamond', pref: { cashback_bps: 1000, buyback_bps: 7000, creator_reward_bps: 2000 } },
];

export default function FeePreferences({ trader }: { trader?: string }) {
  const [cashback, setCashback] = useState(3334);
  const [buyback, setBuyback] = useState(3333);
  const [creatorReward, setCreatorReward] = useState(3333);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const total = cashback + buyback + creatorReward;
  const isValid = total === 10000;

  useEffect(() => {
    if (!trader) return;
    fetch(`/api/v1/account/${trader}/fee-preference`)
      .then((r) => r.json())
      .then((data) => {
        if (data.cashback_bps !== undefined) {
          setCashback(data.cashback_bps);
          setBuyback(data.buyback_bps);
          setCreatorReward(data.creator_reward_bps);
        }
      })
      .catch(() => {});
  }, [trader]);

  const applyPreset = useCallback((pref: FeePreference) => {
    setCashback(pref.cashback_bps);
    setBuyback(pref.buyback_bps);
    setCreatorReward(pref.creator_reward_bps);
    setSaved(false);
  }, []);

  const handleSave = useCallback(async () => {
    if (!isValid || !trader || saving) return;
    setSaving(true);
    try {
      await fetch('/api/v1/account/fee-preference', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trader,
          cashback_bps: cashback,
          buyback_bps: buyback,
          creator_reward_bps: creatorReward,
        }),
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch {
      // ignore
    } finally {
      setSaving(false);
    }
  }, [isValid, trader, saving, cashback, buyback, creatorReward]);

  const adjustSlider = useCallback(
    (field: 'cashback' | 'buyback' | 'creator', value: number) => {
      const clamped = Math.max(0, Math.min(10000, value));
      const remaining = 10000 - clamped;

      if (field === 'cashback') {
        setCashback(clamped);
        const ratio = buyback + creatorReward;
        if (ratio > 0) {
          setBuyback(Math.round((buyback / ratio) * remaining));
          setCreatorReward(remaining - Math.round((buyback / ratio) * remaining));
        } else {
          setBuyback(Math.floor(remaining / 2));
          setCreatorReward(remaining - Math.floor(remaining / 2));
        }
      } else if (field === 'buyback') {
        setBuyback(clamped);
        const ratio = cashback + creatorReward;
        if (ratio > 0) {
          setCashback(Math.round((cashback / ratio) * remaining));
          setCreatorReward(remaining - Math.round((cashback / ratio) * remaining));
        } else {
          setCashback(Math.floor(remaining / 2));
          setCreatorReward(remaining - Math.floor(remaining / 2));
        }
      } else {
        setCreatorReward(clamped);
        const ratio = cashback + buyback;
        if (ratio > 0) {
          setCashback(Math.round((cashback / ratio) * remaining));
          setBuyback(remaining - Math.round((cashback / ratio) * remaining));
        } else {
          setCashback(Math.floor(remaining / 2));
          setBuyback(remaining - Math.floor(remaining / 2));
        }
      }
      setSaved(false);
    },
    [cashback, buyback, creatorReward]
  );

  return (
    <div className="space-y-3">
      <div className="text-[10px] text-lux-dim uppercase tracking-wider font-medium">
        Your Fee Distribution (30% of spot fees)
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-1">
        {PRESETS.map((p) => (
          <button
            key={p.label}
            onClick={() => applyPreset(p.pref)}
            className={clsx(
              'text-[8px] px-2 py-1 rounded-sm border transition-colors uppercase tracking-wider',
              cashback === p.pref.cashback_bps &&
                buyback === p.pref.buyback_bps &&
                creatorReward === p.pref.creator_reward_bps
                ? 'bg-lux-blue/15 text-lux-blue border-lux-blue/30'
                : 'bg-lux-bg text-lux-dim border-lux-border hover:text-lux-muted'
            )}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Sliders */}
      <div className="space-y-2">
        <FeeSlider
          label="Cashback"
          sublabel="Instant rebate to you"
          value={cashback}
          onChange={(v) => adjustSlider('cashback', v)}
          color="text-lux-green"
          accentColor="accent-green-500"
        />
        <FeeSlider
          label="Buyback"
          sublabel="TWAP buy + burn token"
          value={buyback}
          onChange={(v) => adjustSlider('buyback', v)}
          color="text-lux-blue"
          accentColor="accent-blue-500"
        />
        <FeeSlider
          label="Creator Rewards"
          sublabel="Rewards to token creator"
          value={creatorReward}
          onChange={(v) => adjustSlider('creator', v)}
          color="text-lux-yellow"
          accentColor="accent-yellow-500"
        />
      </div>

      {/* Total indicator */}
      <div className="flex items-center justify-between text-[9px]">
        <span className="text-lux-dim">Total</span>
        <span className={clsx('font-mono tabular-nums', isValid ? 'text-lux-green' : 'text-lux-red')}>
          {(total / 100).toFixed(2)}%
          {!isValid && ' (must be 100%)'}
        </span>
      </div>

      {/* Visual bar */}
      <div className="h-2 rounded-full overflow-hidden flex bg-lux-bg border border-lux-border/50">
        <div className="bg-lux-green/60" style={{ width: `${cashback / 100}%` }} />
        <div className="bg-lux-blue/60" style={{ width: `${buyback / 100}%` }} />
        <div className="bg-lux-yellow/60" style={{ width: `${creatorReward / 100}%` }} />
      </div>

      <button
        onClick={handleSave}
        disabled={!isValid || saving}
        className={clsx(
          'w-full py-2 rounded-sm text-[10px] font-bold uppercase tracking-wider transition-all',
          isValid && !saving
            ? saved
              ? 'bg-lux-green/20 text-lux-green border border-lux-green/40'
              : 'bg-lux-blue/20 text-lux-blue border border-lux-blue/40 hover:bg-lux-blue/30'
            : 'bg-lux-border text-lux-dim cursor-not-allowed'
        )}
      >
        {saving ? 'Saving...' : saved ? 'Saved!' : 'Save Preferences'}
      </button>
    </div>
  );
}

function FeeSlider({
  label,
  sublabel,
  value,
  onChange,
  color,
  accentColor,
}: {
  label: string;
  sublabel: string;
  value: number;
  onChange: (v: number) => void;
  color: string;
  accentColor: string;
}) {
  return (
    <div>
      <div className="flex items-center justify-between mb-0.5">
        <div>
          <span className={clsx('text-[9px] font-medium uppercase tracking-wider', color)}>
            {label}
          </span>
          <span className="text-[8px] text-lux-dim ml-1">{sublabel}</span>
        </div>
        <span className={clsx('text-[10px] font-mono tabular-nums font-bold', color)}>
          {(value / 100).toFixed(1)}%
        </span>
      </div>
      <input
        type="range"
        min={0}
        max={10000}
        step={100}
        value={value}
        onChange={(e) => onChange(parseInt(e.target.value))}
        className={clsx('w-full h-1 bg-lux-bg rounded-sm appearance-none cursor-pointer', accentColor)}
      />
    </div>
  );
}
