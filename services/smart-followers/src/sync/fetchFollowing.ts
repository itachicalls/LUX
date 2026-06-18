import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { BrowserContext } from 'playwright';
import { FOLLOWING_CAP, PLAYWRIGHT_STORAGE_STATE, SYNC_MODE } from '../config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const SKIP_PREFIXES = new Set([
  'home',
  'search',
  'compose',
  'notifications',
  'messages',
  'settings',
  'explore',
  'i',
  'intent',
  'hashtag',
  'lists',
  'bookmarks',
  'topics',
  'tos',
  'privacy',
  'login',
]);

function normalizeFollowingHandle(h: string): string | null {
  const x = h.replace(/^@/, '').trim().toLowerCase();
  if (!x || x.length > 30 || !/^[a-z0-9_]+$/.test(x)) return null;
  if (SKIP_PREFIXES.has(x)) return null;
  return x;
}

/**
 * DEV: `fixtures/{username}.json` → `{ "following": ["a","b"] }`
 */
async function loadFixtureFollowing(usernameLower: string): Promise<string[]> {
  const p = path.join(__dirname, '..', '..', 'fixtures', `${usernameLower}.json`);
  if (!fs.existsSync(p)) return [];
  const j = JSON.parse(fs.readFileSync(p, 'utf8')) as { following?: string[] };
  return (j.following || []).map((s) => normalizeFollowingHandle(String(s))).filter(Boolean) as string[];
}

/**
 * X UI changes often — treat as best-effort. Uses one persistent session file.
 * Cap at FOLLOWING_CAP. Random idle already applied by caller between accounts.
 */
async function loadPlaywrightFollowing(usernameLower: string, cap: number): Promise<string[]> {
  const statePath = PLAYWRIGHT_STORAGE_STATE
    ? path.resolve(process.cwd(), PLAYWRIGHT_STORAGE_STATE)
    : '';
  if (!statePath || !fs.existsSync(statePath)) {
    throw new Error(
      'PLAYWRIGHT_STORAGE_STATE must point to an existing auth JSON (run: npm run session:save from services/smart-followers)'
    );
  }

  if (process.env.VERCEL) {
    throw new Error('Playwright sync is disabled on Vercel. Use SYNC_MODE=noop and import:paste locally.');
  }

  const { chromium } = await import('playwright');

  const browser = await chromium.launch({
    headless: process.env.HEADFUL === '1' ? false : true,
  });
  let ctx: BrowserContext | null = null;
  try {
    ctx = await browser.newContext({ storageState: statePath });
    const page = await ctx.newPage();
    const url = `https://x.com/${encodeURIComponent(usernameLower)}/following`;
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90_000 });
    await new Promise((r) => setTimeout(r, 3000 + Math.random() * 4000));
    for (let s = 0; s < 12; s++) {
      await page.evaluate(() => window.scrollBy(0, 1800));
      await new Promise((r) => setTimeout(r, 400 + Math.random() * 400));
    }

    const handles = await page.evaluate(() => {
      const out = new Set<string>();
      const banned = new Set([
        'home',
        'search',
        'compose',
        'notifications',
        'messages',
        'settings',
        'explore',
        'i',
        'intent',
        'hashtag',
        'lists',
        'bookmarks',
        'topics',
        'tos',
        'privacy',
        'login',
      ]);
      for (const a of Array.from(document.querySelectorAll('a[href^="/"]'))) {
        const h = a.getAttribute('href') || '';
        const m = h.match(/^\/([A-Za-z0-9_]{1,30})(\/|\?|$)/);
        if (!m) continue;
        const u = m[1].toLowerCase();
        if (banned.has(u)) continue;
        out.add(u);
      }
      return [...out];
    });

    return handles.slice(0, cap);
  } finally {
    if (ctx) await ctx.close();
    await browser.close();
  }
}

export async function fetchFollowingForSmartAccount(usernameLower: string): Promise<string[]> {
  const cap = FOLLOWING_CAP;
  if (SYNC_MODE === 'noop') {
    return [];
  }
  if (SYNC_MODE === 'fixture') {
    const list = await loadFixtureFollowing(usernameLower);
    return list.slice(0, cap);
  }
  if (SYNC_MODE === 'sync') {
    return loadPlaywrightFollowing(usernameLower, cap);
  }
  return [];
}
