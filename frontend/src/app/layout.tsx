import './globals.css';
import type { Metadata } from 'next';
import { type ReactNode } from 'react';
import WalletProviderWrapper from './WalletProvider';

export const metadata: Metadata = {
  title: 'LUX | The Trading Layer for Memecoins',
  description: 'Long or short any memecoin. Powered by LUX Protocol.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="bg-lux-bg text-lux-text font-mono antialiased">
        <WalletProviderWrapper>{children}</WalletProviderWrapper>
      </body>
    </html>
  );
}
