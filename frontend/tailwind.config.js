/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        lux: {
          bg: '#0a0a0a',
          panel: '#111111',
          border: '#1e1e1e',
          green: '#00ff41',
          red: '#ff073a',
          yellow: '#ffd700',
          blue: '#00d4ff',
          purple: '#8b5cf6',
          dim: '#666666',
          text: '#e0e0e0',
          muted: '#888888',
        }
      },
      fontFamily: {
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
      },
    },
  },
  plugins: [],
};
