#!/usr/bin/env node
/**
 * Headless Playwright persona walk for the Rankworld loop.
 *
 * Usage:
 *   node scripts/persona-walk.mjs [--url https://preview.rankworld.pages.dev]
 *
 * Runs three personas:
 *   Alex   (Creator)  — creates a bracket end-to-end, mobile 375px
 *   Sam    (Voter)    — opens /browse, finds a bracket, casts all votes, mobile 375px
 *   Jordan (Explorer) — browses the site, navigates to a bracket, desktop 1280px
 *
 * Screenshots are uploaded to R2 (rankworld-screenshots) via wrangler r2 object put.
 * Nothing is committed to the repo.
 *
 * STDOUT: JSON summary { url, timestamp, r2Prefix, passed, total, personas }
 * STDERR: upload log and report path
 * Exit 0 if all personas pass; 1 if any dead end.
 */

import { chromium } from '@playwright/test';
import { writeFileSync, mkdirSync, rmSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';

const BASE_URL = (() => {
  const idx = process.argv.indexOf('--url');
  return idx !== -1 ? process.argv[idx + 1] : 'https://preview.rankworld.pages.dev';
})();

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const NOW = new Date().toISOString().slice(0, 16).replace('T', '_').replace(':', '-');
// Temp dir for screenshots before upload — not committed
const TMP_DIR = join(ROOT, '.playwright-tmp', NOW);
mkdirSync(TMP_DIR, { recursive: true });

const R2_BUCKET = 'rankworld-screenshots';
const R2_PREFIX = `walks/${NOW}`;
const r2Urls = {}; // label -> R2 key

async function shot(page, label) {
  const file = join(TMP_DIR, `${label}.png`);
  await page.screenshot({ path: file, fullPage: false });
  return file;
}

async function uploadShot(localPath, label) {
  const key = `${R2_PREFIX}/${label}.png`;
  try {
    execSync(
      `npx wrangler r2 object put "${R2_BUCKET}/${key}" --file="${localPath}" --content-type=image/png 2>/dev/null`,
      { cwd: ROOT, timeout: 15000 }
    );
    r2Urls[label] = `r2://${R2_BUCKET}/${key}`;
  } catch {
    r2Urls[label] = `upload-failed:${label}`;
  }
}

async function shotAndUpload(page, label) {
  const file = await shot(page, label);
  await uploadShot(file, label);
  return r2Urls[label];
}

const results = [];

async function runPersona(name, fn) {
  const browser = await chromium.launch({ headless: true });
  const steps = [];
  const friction = [];
  let ok = true;
  try {
    await fn(browser, steps, friction);
  } catch (err) {
    ok = false;
    friction.push(`DEAD END: ${err.message.slice(0, 200)}`);
    steps.push({ name: 'uncaught error', ok: false, note: err.message.slice(0, 200) });
  } finally {
    await browser.close();
  }
  const result = { persona: name, ok, steps, friction };
  results.push(result);
  return result;
}

// ─── Alex: Creator ───────────────────────────────────────────────────────────
await runPersona('Alex (Creator, mobile)', async (browser, steps, friction) => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true });
  const p = await ctx.newPage();

  await p.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(1500);
  await shotAndUpload(p, 'alex_01_home');
  steps.push({ name: 'load homepage', ok: true });

  // Click the create CTA — uses data-testid="hero-create-cta"
  const cta = p.locator('[data-testid="hero-create-cta"]').first();
  if (await cta.isVisible({ timeout: 3000 }).catch(() => false)) {
    await cta.click();
    steps.push({ name: 'click create CTA', ok: true });
  } else {
    friction.push('data-testid="hero-create-cta" not visible — navigating directly');
    steps.push({ name: 'click create CTA', ok: false, note: 'testid not found, used direct nav' });
    await p.goto(`${BASE_URL}/create`, { waitUntil: 'domcontentloaded' });
  }

  await p.waitForURL(/\/create/, { timeout: 5000 }).catch(() => {});
  await p.waitForTimeout(1500);
  await shotAndUpload(p, 'alex_02_create_step1');

  // Fill title — input has no explicit type attr; use placeholder text
  const titleInput = p.locator('input[placeholder*="hip-hop"], input[placeholder*="albums"]').first();
  try {
    await titleInput.waitFor({ state: 'visible', timeout: 8000 });
    await titleInput.fill('Best Pizza Toppings');
    steps.push({ name: 'enter bracket title', ok: true });
  } catch {
    // Fallback to any input
    if (await p.locator('input').first().isVisible({ timeout: 2000 }).catch(() => false)) {
      await p.locator('input').first().fill('Best Pizza Toppings');
      steps.push({ name: 'enter bracket title', ok: true, note: 'fallback selector' });
    } else {
      friction.push('Title input not visible after navigation');
      steps.push({ name: 'enter bracket title', ok: false });
    }
  }

  // Click size 8 button (text starts with "8")
  let sizeClicked = false;
  for (const btn of await p.locator('button').all()) {
    const t = (await btn.textContent().catch(() => '')) ?? '';
    if (t.trim().startsWith('8')) { await btn.click(); sizeClicked = true; break; }
  }
  steps.push({ name: 'select size 8', ok: sizeClicked });
  if (!sizeClicked) friction.push('Size button "8" not found');

  // Click Continue to items (enabled once title ≥ 2 chars)
  const continueBtn = p.locator('button:has-text("Continue")');
  try {
    await continueBtn.waitFor({ state: 'visible', timeout: 3000 });
    await p.waitForFunction(() => {
      const btn = [...document.querySelectorAll('button')].find(b => b.textContent?.includes('Continue'));
      return btn && !btn.disabled;
    }, { timeout: 5000 });
    await continueBtn.click();
    await p.waitForTimeout(1000);
    steps.push({ name: 'continue to items', ok: true });
  } catch (e) {
    friction.push(`Continue button not clickable: ${e.message.slice(0, 80)}`);
    steps.push({ name: 'continue to items', ok: false });
  }

  await shotAndUpload(p, 'alex_03_items');

  // Fill 8 item inputs (placeholder "Item 1"…"Item 8")
  const itemInputs = await p.locator('input[placeholder^="Item "]').all();
  const names = ['Pepperoni', 'Mushrooms', 'Sausage', 'Onions', 'Peppers', 'Olives', 'Basil', 'Jalapeños'];
  if (itemInputs.length >= 8) {
    for (let i = 0; i < 8; i++) await itemInputs[i].fill(names[i]);
    steps.push({ name: 'enter 8 items', ok: true });
  } else {
    friction.push(`Only ${itemInputs.length}/8 item inputs visible`);
    steps.push({ name: 'enter items', ok: false, note: `${itemInputs.length}/8` });
    for (let i = 0; i < Math.min(itemInputs.length, 8); i++) await itemInputs[i].fill(names[i]);
  }

  // Click Review bracket → (items step advance)
  const reviewBtn = p.locator('button:has-text("Review bracket")').first();
  try {
    await reviewBtn.waitFor({ state: 'visible', timeout: 5000 });
    await p.waitForFunction(() => {
      const btn = [...document.querySelectorAll('button')].find(b => b.textContent?.includes('Review'));
      return btn && !btn.disabled;
    }, { timeout: 5000 });
    await reviewBtn.click();
    await p.waitForTimeout(1000);
    steps.push({ name: 'advance to review', ok: true });
  } catch (e) {
    friction.push(`Review button not clickable: ${e.message.slice(0, 80)}`);
    steps.push({ name: 'advance to review', ok: false });
  }

  await shotAndUpload(p, 'alex_04_review');

  // On review step: Turnstile. On preview (IS_TEST=true) a hidden bypass button
  // with data-testid="turnstile-bypass" is rendered; clicking it injects the test token.
  await p.waitForTimeout(500);
  const bypass = p.locator('[data-testid="turnstile-bypass"]').first();
  const hasBypass = await bypass.count().then(n => n > 0).catch(() => false);
  if (hasBypass) {
    // Hidden button — click it via evaluate to trigger the React onVerify callback
    await p.locator('[data-testid="turnstile-bypass"]').evaluate((el) => el.click());
    await p.waitForTimeout(300);
    steps.push({ name: 'Turnstile bypass (test key)', ok: true });
  } else {
    // Not a preview build — wait for real Turnstile widget to auto-pass
    let tsReady = false;
    for (let i = 0; i < 20; i++) {
      const disabled = await p.locator('button:has-text("Create bracket")').isDisabled().catch(() => true);
      if (!disabled) { tsReady = true; break; }
      await p.waitForTimeout(750);
    }
    steps.push({ name: 'Turnstile auto-pass', ok: tsReady, note: tsReady ? 'passed' : 'timed out 15s' });
    if (!tsReady) friction.push('Turnstile timed out — build preview with npm run pages:build:preview');
  }

  // Click Create bracket →
  const createBtn = p.locator('button:has-text("Create bracket")').first();
  if (await createBtn.isVisible({ timeout: 2000 }).catch(() => false) && !await createBtn.isDisabled().catch(() => true)) {
    await createBtn.click();
    await p.waitForURL(/\/b\//, { timeout: 10000 }).catch(() => {});
    steps.push({ name: 'submit bracket', ok: true });
  } else {
    friction.push('Create bracket button disabled or not visible');
    steps.push({ name: 'submit bracket', ok: false, note: tsReady ? 'button missing' : 'Turnstile blocked' });
  }

  await p.waitForTimeout(1500);
  await shotAndUpload(p, 'alex_05_bracket_page');

  const finalUrl = p.url();
  const onBracket = finalUrl.includes('/b/');
  steps.push({ name: 'land on bracket page', ok: onBracket, note: onBracket ? finalUrl : `at ${finalUrl}` });
  if (!onBracket) friction.push(`Expected /b/ URL after create; got ${finalUrl}`);

  await ctx.close();
});

// ─── Sam: Voter ───────────────────────────────────────────────────────────────
await runPersona('Sam (Voter, mobile)', async (browser, steps, friction) => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true });
  const p = await ctx.newPage();

  await p.goto(`${BASE_URL}/browse`, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(1500);
  await shotAndUpload(p, 'sam_01_browse');
  steps.push({ name: 'load /browse', ok: true });

  // Bracket cards — data-testid="bracket-card"
  const cards = p.locator('[data-testid="bracket-card"]');
  const count = await cards.count();
  steps.push({ name: 'brackets visible', ok: count > 0, note: `${count} cards` });
  if (count === 0) {
    friction.push('No data-testid="bracket-card" elements on /browse');
    return;
  }

  await cards.first().click();
  await p.waitForLoadState('domcontentloaded');
  await p.waitForTimeout(2000);
  await shotAndUpload(p, 'sam_02_bracket');
  steps.push({ name: 'open bracket', ok: true });

  // Vote using data-testid="vote-slot"
  let votescast = 0;
  const failedVotes = [];
  p.on('response', (r) => {
    if (r.request().method() !== 'PUT' || !r.url().includes('/api/brackets/')) return;
    if (r.ok()) votescast++; else failedVotes.push(r.status());
  });
  for (let round = 0; round < 15; round++) {
    const slot = p.locator('[data-testid="vote-slot"]').first();
    if (!await slot.isVisible({ timeout: 1000 }).catch(() => false)) break;
    await slot.click();
    await p.waitForTimeout(900);
    if (failedVotes.length) break;
  }
  if (failedVotes.length) {
    friction.push(`Vote request failed: HTTP ${failedVotes.join(', ')}`);
    steps.push({ name: 'votes accepted by API', ok: false, note: `HTTP ${failedVotes.join(', ')}` });
  }
  await shotAndUpload(p, 'sam_03_voted');
  steps.push({ name: `cast ${votescast} votes`, ok: votescast > 0, note: votescast === 0 ? 'no vote-slot testids found' : undefined });
  if (votescast === 0) friction.push('No data-testid="vote-slot" elements found on bracket page');

  await ctx.close();
});

// ─── Jordan: Explorer ─────────────────────────────────────────────────────────
await runPersona('Jordan (Explorer, desktop)', async (browser, steps, friction) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage();

  await p.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(1500);
  await shotAndUpload(p, 'jordan_01_home');
  steps.push({ name: 'load homepage', ok: true });

  const h1Text = await p.locator('h1').first().textContent({ timeout: 3000 }).catch(() => '');
  steps.push({ name: 'h1 visible', ok: h1Text.length > 0, note: h1Text || 'no h1' });
  if (!h1Text) friction.push('No h1 visible above the fold');

  const browseLink = p.locator('a[href="/browse"], a:has-text("Browse"), a:has-text("Explore")').first();
  if (await browseLink.isVisible({ timeout: 2000 }).catch(() => false)) {
    await browseLink.click();
    steps.push({ name: 'click Browse in nav', ok: true });
  } else {
    friction.push('No Browse link in nav');
    steps.push({ name: 'navigate to browse', ok: false, note: 'link not in nav' });
    await p.goto(`${BASE_URL}/browse`);
  }

  await p.waitForLoadState('domcontentloaded');
  await p.waitForTimeout(1500);
  await shotAndUpload(p, 'jordan_02_browse');

  // Click bracket card — data-testid="bracket-card"
  const card = p.locator('[data-testid="bracket-card"]').first();
  if (await card.isVisible({ timeout: 3000 }).catch(() => false)) {
    await card.click();
    await p.waitForLoadState('domcontentloaded');
    await p.waitForTimeout(1500);
    await shotAndUpload(p, 'jordan_03_bracket');
    steps.push({ name: 'open bracket card', ok: true });
  } else {
    friction.push('No data-testid="bracket-card" on /browse');
    steps.push({ name: 'open bracket card', ok: false });
  }

  // Share button — data-testid="share-btn"
  const shareBtn = p.locator('[data-testid="share-btn"]').first();
  const hasShare = await shareBtn.isVisible({ timeout: 2000 }).catch(() => false);
  steps.push({ name: 'share button visible', ok: hasShare });
  if (!hasShare) friction.push('No data-testid="share-btn" on bracket page');

  // Report button — data-testid="report-btn"
  const reportBtn = p.locator('[data-testid="report-btn"]').first();
  const hasReport = await reportBtn.isVisible({ timeout: 1000 }).catch(() => false);
  steps.push({ name: 'report button visible', ok: hasReport });
  if (!hasReport) friction.push('No data-testid="report-btn" on bracket page');

  await ctx.close();
});

// ─── Upload report and clean up tmp ──────────────────────────────────────────
const allOk = results.every(r => r.ok);
const summary = {
  url: BASE_URL,
  timestamp: new Date().toISOString(),
  r2Prefix: `r2://${R2_BUCKET}/${R2_PREFIX}/`,
  screenshots: r2Urls,
  passed: results.filter(r => r.ok).length,
  total: results.length,
  personas: results,
};

// Write report to tmp, then upload it
const reportLines = [
  `# Persona Walk — ${NOW}`,
  `URL: ${BASE_URL}`,
  `Passed: ${summary.passed}/${summary.total}`,
  `Screenshots: ${summary.r2Prefix}`,
  '',
];
for (const r of results) {
  reportLines.push(`## ${r.persona} — ${r.ok ? '✅ PASS' : '❌ FAIL'}`);
  for (const s of r.steps) {
    reportLines.push(`  ${s.ok ? '✓' : '✗'} ${s.name}${s.note ? ' — ' + s.note : ''}`);
  }
  if (r.friction.length) {
    reportLines.push('  **Friction:**');
    for (const f of r.friction) reportLines.push(`  - ${f}`);
  }
  reportLines.push('');
}

const reportPath = join(TMP_DIR, 'report.md');
writeFileSync(reportPath, reportLines.join('\n'));
try {
  execSync(
    `npx wrangler r2 object put "${R2_BUCKET}/${R2_PREFIX}/report.md" --file="${reportPath}" --content-type=text/markdown 2>/dev/null`,
    { cwd: ROOT, timeout: 15000 }
  );
  process.stderr.write(`Report uploaded: r2://${R2_BUCKET}/${R2_PREFIX}/report.md\n`);
} catch {
  process.stderr.write(`Report upload failed — file at ${reportPath}\n`);
}

// Clean up tmp screenshots
try { rmSync(TMP_DIR, { recursive: true, force: true }); } catch {}

console.log(JSON.stringify(summary, null, 2));
process.exit(allOk ? 0 : 1);
