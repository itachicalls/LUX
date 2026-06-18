/**
 * Opens a real-ish browser (persistent profile + anti-detection tweaks) for X login,
 * then writes Playwright `storageState` JSON for the sync job.
 *
 * If login loops on username/password, X is usually blocking automation — this script
 * uses a disk profile, masks `navigator.webdriver`, and relaxes some automation flags.
 */
import fs from 'node:fs';
import path from 'node:path';
import * as readline from 'node:readline';
import { chromium, type BrowserContext } from 'playwright';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env'), override: true });

const fromEnv = process.env.PLAYWRIGHT_STORAGE_STATE?.trim();
const defaultFile = path.join(__dirname, '..', 'x-storage-state.json');
const outPath = path.resolve(process.cwd(), fromEnv || defaultFile);
const profileDir = path.join(__dirname, '..', '.pw-x-profile');

/** If set, wait N seconds then save (no Enter). */
const autoSec = Math.max(0, parseInt(process.env.X_SESSION_AUTO_SECONDS || '0', 10) || 0);
const overwrite = process.env.X_SESSION_OVERWRITE === '1';

const UA_CHROME_WIN =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';

async function launchXContext(): Promise<BrowserContext> {
  if (!fs.existsSync(profileDir)) {
    fs.mkdirSync(profileDir, { recursive: true });
  }

  const win = process.platform === 'win32';
  const tryChannels = win ? (['msedge', 'chrome'] as const) : (['chrome', 'msedge'] as const);

  const baseOpts = {
    headless: false,
    viewport: { width: 1280, height: 800 },
    locale: 'en-US',
    timezoneId: 'America/Chicago',
    userAgent: UA_CHROME_WIN,
    args: [
      '--disable-blink-features=AutomationControlled',
      '--disable-dev-shm-usage',
    ] as string[],
    ignoreDefaultArgs: ['--enable-automation'] as string[],
  };

  let last: unknown;
  for (const channel of tryChannels) {
    try {
      return await chromium.launchPersistentContext(profileDir, {
        ...baseOpts,
        channel,
      });
    } catch (e) {
      last = e;
    }
  }
  try {
    return await chromium.launchPersistentContext(profileDir, { ...baseOpts });
  } catch (e) {
    throw last ?? e;
  }
}

async function main() {
  if (fs.existsSync(outPath) && !overwrite) {
    const rl0 = readline.createInterface({ input: process.stdin, output: process.stdout });
    const ans = await new Promise<string>((resolve) => {
      rl0.question(`File already exists: ${outPath}\nOverwrite? [y/N] `, resolve);
    });
    rl0.close();
    if (ans.trim().toLowerCase() !== 'y') {
      console.log('Aborted.');
      return;
    }
  } else if (fs.existsSync(outPath) && overwrite) {
    console.log(`(overwriting ${outPath} — X_SESSION_OVERWRITE=1)\n`);
  }

  console.log('');
  console.log('  \u2500 X login (persistent profile + less obvious automation) \u2500');
  if (autoSec > 0) {
    console.log(`  You have ${autoSec}s — sign in, then wait for auto-save.\n`);
  } else {
    console.log('  Sign in, then press Enter in this terminal to save the session.\n');
  }
  console.log(`  Session JSON: ${outPath}`);
  console.log(`  Browser profile: ${profileDir} (reused on next run)\n`);

  const ctx = await launchXContext();
  await ctx.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false });
  });

  const page = await ctx.newPage();
  // /login often behaves better than /i/flow/login in embedded Chromium
  await page.goto('https://x.com/login', { waitUntil: 'domcontentloaded' });

  if (autoSec > 0) {
    for (let left = autoSec; left > 0; left--) {
      process.stdout.write(`\r  ${left}s left until session save \u2014 finish logging in… `);
      await new Promise((r) => setTimeout(r, 1000));
    }
    process.stdout.write('\r  Saving session…\n');
  } else {
    await new Promise<void>((resolve) => {
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      rl.question('>>> Press Enter when you are on the home timeline… ', () => {
        rl.close();
        resolve();
      });
    });
  }

  await ctx.storageState({ path: outPath });
  await ctx.close();
  const line = `PLAYWRIGHT_STORAGE_STATE=${outPath.replace(/\\/g, '/')}`;
  const envPath = path.join(__dirname, '..', '.env');
  if (fs.existsSync(envPath)) {
    let raw = fs.readFileSync(envPath, 'utf8');
    if (!/^PLAYWRIGHT_STORAGE_STATE=/m.test(raw)) {
      raw = raw.replace(/\s*$/, '') + `\n${line}\n`;
      fs.writeFileSync(envPath, raw, 'utf8');
      console.log(`\n  Saved. Appended to .env: ${line}`);
    } else {
      console.log(`\n  Saved. Ensure .env has:\n  ${line}`);
    }
  } else {
    console.log(`\n  Saved. Add to services/smart-followers/.env:\n  ${line}`);
  }
  console.log(`\n  Next:  npm run sync:backfill  (from repo root)\n`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
