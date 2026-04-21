'use client';

import clsx from 'clsx';
import { TokenInfo } from '@/stores/tokens';
import { formatNumber, formatPercent, shortenAddress, timeAgo } from '@/lib/format';
import { useTokenLogoChain } from '@/hooks/useTokenLogoChain';

function TwitterIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" className="opacity-70">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

function TelegramIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" className="opacity-70">
      <path d="M11.944 0A12 12 0 000 12a12 12 0 0012 12 12 12 0 0012-12A12 12 0 0012 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 01.171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.479.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
    </svg>
  );
}

export default function TokenPipelineRow({
  token,
  onSelect,
}: {
  token: TokenInfo;
  onSelect: (t: TokenInfo) => void;
}) {
  const { hasImage, imgProps } = useTokenLogoChain(token.mint, token.imageUrl, token.symbol);

  const twitter = token.socials?.find((s) => s.type === 'twitter');
  const telegram = token.socials?.find((s) => s.type === 'telegram');
  const website = token.websites?.[0];
  const age = timeAgo(token.createdAt);

  return (
    <button
      type="button"
      onClick={() => onSelect(token)}
      className="w-full text-left px-3.5 py-3 rounded-xl border border-lux-border/25 bg-[#0b0b0e] hover:bg-white/[0.04] hover:border-lux-border/50 transition-colors flex gap-3.5 group min-h-[84px]"
    >
      <div className="shrink-0 w-[58px] flex flex-col items-center gap-1">
        {hasImage ? (
          <img
            {...imgProps}
            alt=""
            className="w-[58px] h-[58px] rounded-full object-cover border border-lux-border/30 bg-lux-panel"
          />
        ) : (
          <div className="w-[58px] h-[58px] rounded-full bg-lux-panel border border-lux-border/40 flex items-center justify-center text-base font-bold text-lux-muted">
            {token.symbol.slice(0, 2)}
          </div>
        )}
        <span className="text-[11px] text-lux-dim tabular-nums leading-none">{age.replace(' ago', '')}</span>
      </div>

      <div className="flex-1 min-w-0 py-0.5">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-base font-bold text-white truncate">{token.symbol}</span>
          <span className="text-xs px-2 py-0.5 rounded-md bg-lux-panel text-lux-dim border border-lux-border/40 truncate max-w-[220px]">
            {token.name}
          </span>
        </div>
        <div className="text-xs text-lux-muted font-mono mt-1">{shortenAddress(token.mint, 4)}</div>
        <div className="flex items-center gap-1.5 mt-1">
          {twitter && (
            <a href={twitter.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="text-lux-dim hover:text-[#1DA1F2]">
              <TwitterIcon />
            </a>
          )}
          {telegram && (
            <a href={telegram.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="text-lux-dim hover:text-[#0088cc]">
              <TelegramIcon />
            </a>
          )}
          {website && (
            <a href={website} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="text-[10px] text-lux-dim hover:text-white">
              web
            </a>
          )}
        </div>
      </div>

      <div className="shrink-0 text-right flex flex-col justify-center gap-1 py-0.5 min-w-[100px]">
        <div
          className={clsx(
            'text-base font-bold tabular-nums',
            token.change24h >= 0 ? 'text-lux-green' : 'text-lux-red'
          )}
        >
          {formatPercent(token.change24h)}
        </div>
        <div className="text-xs text-lux-dim">
          V <span className="text-lux-muted">${formatNumber(token.volume24h)}</span>
        </div>
        <div className="text-sm font-bold text-lux-blue tabular-nums">MC ${formatNumber(token.marketCap)}</div>
      </div>
    </button>
  );
}
