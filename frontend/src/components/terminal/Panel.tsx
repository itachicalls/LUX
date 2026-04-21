'use client';

import { ReactNode } from 'react';
import clsx from 'clsx';

interface PanelProps {
  title: string;
  children: ReactNode;
  className?: string;
  headerRight?: ReactNode;
  noPadding?: boolean;
}

export default function Panel({
  title,
  children,
  className,
  headerRight,
  noPadding = false,
}: PanelProps) {
  return (
    <div
      className={clsx(
        'flex flex-col bg-lux-panel border border-lux-border rounded-sm overflow-hidden',
        className
      )}
    >
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-lux-border bg-[#0d0d0d] shrink-0">
        <span className="text-[11px] font-medium text-lux-dim uppercase tracking-wider">
          {title}
        </span>
        {headerRight && (
          <div className="flex items-center gap-2">{headerRight}</div>
        )}
      </div>
      <div
        className={clsx(
          'flex-1 flex flex-col overflow-hidden min-h-0',
          !noPadding && 'p-2'
        )}
      >
        {children}
      </div>
    </div>
  );
}
