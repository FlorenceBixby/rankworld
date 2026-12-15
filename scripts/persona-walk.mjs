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
 * Outputs:
 *   docs/screenshots/YYYY-MM-DD_HH-MM/<persona>_<step>.png
 *   STDOUT: JSON summary { persona, steps: [{name, ok, note}], friction: string[] }
 *   Exit code 0 if all personas pass; 1 if any dead end
 */

import { chromium } from '@playwright/test';
import { writeFileSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const BASE_URL = (() => {
  const idx = process.argv.indexOf('--url');
  return idx !== -1 ? process.argv[idx + 1] : 'https://preview.rankworld.pages.dev';
})();

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const NOW = new Date().toISOString().slice(0, 16).replace('T', '_').replace(':', '-');
const SHOT_DIR = join(ROOT, 'docs', 'screenshots', NOW);
mkdirSync(SHOT_DIR, { recursive: true });

const results = [];

async function shot(page, label) {
  const file = join(SHOT_DIR, `${label}.png`);
  await page.screenshot({ path: file, fullPage: false });
  return file;
}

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

  // 1. Load homepage
  await p.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(1500);
  await shot(p, 'alex_01_home');
  steps.push({ name: 'load homepage', ok: true });

  // 2. Find and click the create CTA
  const ctaSelectors = [
    'a[href="/create"]',
    'a[href*="create"]',
    'a:has-text("Create")',
    'button:has-text("Create")',
    'a:has-text("Start a bracket")',
    'a:has-text("Get started")',
  ];
  let ctaFound = false;
  for (const sel of ctaSelectors) {
    if (await p.locator(sel).first().isVisible({ timeout: 1000 }).catch(() => false)) {
      await p.locator(sel).first().click();
      ctaFound = true;
      break;
    }
  }
  if (!ctaFound) {
    friction.push('No visible Create CTA on homepage (tried: ' + ctaSelectors.join(', ') + ')');
    steps.push({ name: 'find create CTA', ok: false, note: 'CTA not found' });
    // Try navigating directly
    await p.goto(`${BASE_URL}/create`, { waitUntil: 'domcontentloaded' });
  } else {
    steps.push({ name: 'click create CTA', ok: true });
  }

  await p.waitForTimeout(1500);
  await shot(p, 'alex_02_create_step1');

  // 3. Wait for navigation to /create, then fill title
  // The CTA is <Link href="/create"><motion.button> — may need to wait for navigation
  await p.waitForURL(/\/create/, { timeout: 5000 }).catch(() => {});
  const urlAfterCTA = p.url();
  if (!urlAfterCTA.includes('/create')) {
    // CTA didn't navigate — go directly
    friction.push(`CTA did not navigate to /create (stayed at ${urlAfterCTA})`);
    await p.goto(`${BASE_URL}/create`, { waitUntil: 'domcontentloaded' });
    await p.waitForTimeout(1500);
  }

  // Input has no explicit type attr in React — use placeholder text instead
  const titleInput = p.locator('input[placeholder*="hip-hop"], input[placeholder*="ranking"], input[placeholder*="albums"]').first();
  try {
    await titleInput.waitFor({ state: 'visible', timeout: 8000 });
    await titleInput.fill('Best Pizza Toppings');
    steps.push({ name: 'enter bracket title', ok: true });
  } catch {
    // Fallback: any input element
    const anyInput = p.locator('input').first();
    const anyVisible = await anyInput.isVisible({ timeout: 2000 }).catch(() => false);
    if (anyVisible) {
      await anyInput.fill('Best Pizza Toppings');
      steps.push({ name: 'enter bracket title', ok: true, note: 'used fallback input selector' });
    } else {
      friction.push('Title input not visible on create page');
      steps.push({ name: 'enter bracket title', ok: false, note: 'input not found after 8s' });
    }
  }

  // 4. Pick size 8 (button text starts with "8")
  let sizeClicked = false;
  for (const btn of await p.locator('button').all()) {
    const t = (await btn.textContent().catch(() => '')) ?? '';
    if (t.trim().startsWith('8')) {
      await btn.click();
      sizeClicked = true;
      break;
    }
  }
  if (!sizeClicked) {
    friction.push('Size button "8" not found — no button text starts with "8"');
    steps.push({ name: 'select size 8', ok: false });
  } else {
    steps.push({ name: 'select size 8', ok: true });
  }

  // 5. Click Continue → goes to 'items' step (React state; button is disabled until title ≥ 2 chars)
  const continueBtn = p.locator('button:has-text("Continue")');
  try {
    await continueBtn.waitFor({ state: 'visible', timeout: 3000 });
    // Wait for it to be enabled (title must be ≥ 2 chars)
    await p.waitForFunction(() => {
      const btn = [...document.querySelectorAll('button')].find(b => b.textContent?.includes('Continue'));
      return btn && !btn.disabled;
    }, { timeout: 5000 });
    await continueBtn.click();
    await p.waitForTimeout(1000);
    steps.push({ name: 'click Continue to items', ok: true });
  } catch (e) {
    friction.push(`Continue button not clickable: ${e.message.slice(0, 80)}`);
    steps.push({ name: 'click Continue to items', ok: false });
  }

  await shot(p, 'alex_03_create_step2_items');

  // 6. Fill 8 item inputs (placeholder: "Item 1" … "Item 8")
  const itemInputs = await p.locator('input[placeholder^="Item "]').all();
  const itemNames = ['Pepperoni', 'Mushrooms', 'Sausage', 'Onions', 'Peppers', 'Olives', 'Basil', 'Jalapeños'];
  if (itemInputs.length >= 8) {
    for (let i = 0; i < 8; i++) await itemInputs[i].fill(itemNames[i]);
    steps.push({ name: 'enter 8 items', ok: true });
  } else {
    friction.push(`Only ${itemInputs.length}/8 item inputs visible`);
    steps.push({ name: 'enter items', ok: false, note: `${itemInputs.length}/8 found` });
    for (let i = 0; i < Math.min(itemInputs.length, 8); i++) await itemInputs[i].fill(itemNames[i]);
  }

  await shot(p, 'alex_04_items_filled');

  // 7. Click "Review bracket →" (items step advance button)
  const reviewBtn = p.locator('button:has-text("Review bracket"), button:has-text("Review")').first();
  try {
    await reviewBtn.waitFor({ state: 'visible', timeout: 5000 });
    await p.waitForFunction(() => {
      const btn = [...document.querySelectorAll('button')].find(b => b.textContent?.includes('Review'));
      return btn && !btn.disabled;
    }, { timeout: 5000 });
    await reviewBtn.click();
    await p.waitForTimeout(1000);
    steps.push({ name: 'advance to review step', ok: true });
  } catch (e) {
    friction.push(`Review bracket button not clickable: ${e.message.slice(0, 80)}`);
    steps.push({ name: 'advance to review step', ok: false });
  }

  await shot(p, 'alex_05_review');

  // 8. Click Create / Submit (review step)
  // Review step has Turnstile — inject preview test token to unblock the submit button
  // Preview uses test sitekey; test secret '1x0000000000000000000000000000000AA' always passes.
  // We trigger the React onVerify callback by finding the Turnstile widget's CF callback.
  await p.waitForTimeout(1500); // let Turnstile widget render
  await p.evaluate(() => {
    // Try the global Turnstile callback pattern CF uses
    const testToken = '1x00000000000000000000BB'; // CF test token that always passes
    // Find the React fiber on the Turnstile iframe container to call onVerify
    if (window.__turnstileTestOverride) { window.__turnstileTestOverride(testToken); return; }
    // Fallback: call window.turnstile if available
    if (window.turnstile && typeof window.turnstile.getResponse === 'function') return;
    // Last resort: dispatch a custom event that the Turnstile component might listen to
    document.dispatchEvent(new CustomEvent('cf-turnstile-callback', { detail: testToken }));
  });

  // Review step button: "Create bracket →" (disabled until tsToken set)
  const createBtn = p.locator('button:has-text("Create bracket"), button:has-text("Creating")').first();
  const btnVisible = await createBtn.isVisible({ timeout: 3000 }).catch(() => false);
  if (!btnVisible) {
    friction.push('Create bracket button not visible on review step');
    steps.push({ name: 'submit bracket', ok: false, note: 'button not found' });
  } else {
    // Check if Turnstile unblocked it
    const disabled = await createBtn.isDisabled().catch(() => true);
    if (disabled) {
      friction.push('Create bracket button disabled — Turnstile did not complete in headless mode (expected; preview uses test secret)');
      steps.push({ name: 'submit bracket', ok: false, note: 'Turnstile gate: disabled in headless' });
    } else {
      await createBtn.click();
      await p.waitForURL(/\/b\//, { timeout: 10000 }).catch(() => {});
      steps.push({ name: 'submit bracket', ok: true });
    }
  }

  await p.waitForTimeout(1500);
  await shot(p, 'alex_06_post_create');

  const finalUrl = p.url();
  const onBracket = finalUrl.includes('/b/');
  steps.push({ name: 'land on bracket page', ok: onBracket, note: onBracket ? finalUrl : `ended at ${finalUrl}` });
  if (!onBracket) friction.push(`After submit, ended at ${finalUrl} — expected /b/ URL`);

  await ctx.close();
});

// ─── Sam: Voter ───────────────────────────────────────────────────────────────
await runPersona('Sam (Voter, mobile)', async (browser, steps, friction) => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true });
  const p = await ctx.newPage();

  await p.goto(`${BASE_URL}/browse`, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(1500);
  await shot(p, 'sam_01_browse');
  steps.push({ name: 'load /browse', ok: true });

  // Check bracket cards (links to /b/...)
  const cards = p.locator('a[href*="/b/"]');
  const count = await cards.count();
  steps.push({ name: 'brackets visible', ok: count > 0, note: `${count} cards` });
  if (count === 0) {
    friction.push('No bracket cards (/b/ links) visible on /browse');
    return;
  }

  await cards.first().click();
  await p.waitForLoadState('domcontentloaded');
  await p.waitForTimeout(2000);
  await shot(p, 'sam_02_bracket_page');
  steps.push({ name: 'open bracket', ok: true });

  // Vote slots are motion.div with cursor:pointer — click visible clickable team slots
  // They have no data-testid. Strategy: find divs with cursor=pointer in the bracket area.
  let votescast = 0;
  for (let round = 0; round < 15; round++) {
    // Find divs with style cursor=pointer that aren't already winners (lighter background)
    const clickable = await p.evaluate(() => {
      const all = [...document.querySelectorAll('div')];
      return all
        .filter(el => {
          const cs = window.getComputedStyle(el);
          // SLOT_H=44 in BracketView.tsx; cursor:pointer means it's a pickable team slot
          return cs.cursor === 'pointer' && cs.height === '44px' && cs.alignItems === 'center';
        })
        .map(el => {
          const r = el.getBoundingClientRect();
          return { x: r.x + r.width / 2, y: r.y + r.height / 2, text: el.textContent?.trim().slice(0, 30) };
        })
        .filter(c => c.y > 0 && c.y < window.innerHeight && c.x > 0);
    });
    if (clickable.length === 0) break;
    await p.mouse.click(clickable[0].x, clickable[0].y);
    votescast++;
    await p.waitForTimeout(300);
  }

  await shot(p, 'sam_03_after_voting');
  steps.push({ name: `cast ${votescast} votes`, ok: votescast > 0, note: votescast === 0 ? 'no clickable vote slots found' : undefined });
  if (votescast === 0) friction.push('Could not find clickable vote slots (expected motion.div with cursor:pointer, height 36px)');

  // Check for champion banner
  const champText = await p.evaluate(() => {
    const els = [...document.querySelectorAll('*')];
    return els.find(e => e.textContent?.includes('Champion') || e.textContent?.includes('Winner'))?.textContent?.trim().slice(0, 60) ?? null;
  });
  steps.push({ name: 'champion or progress visible', ok: votescast > 0 || !!champText });

  await ctx.close();
});

// ─── Jordan: Explorer ─────────────────────────────────────────────────────────
await runPersona('Jordan (Explorer, desktop)', async (browser, steps, friction) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage();

  await p.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(1500);
  await shot(p, 'jordan_01_home');
  steps.push({ name: 'load homepage', ok: true });

  // h1 check
  const h1Text = await p.locator('h1').first().textContent({ timeout: 3000 }).catch(() => '');
  steps.push({ name: 'h1 visible', ok: h1Text.length > 0, note: h1Text || 'no h1' });
  if (!h1Text) friction.push('No h1 visible above the fold');

  // Nav to browse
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
  await shot(p, 'jordan_02_browse');

  // Click first bracket card
  const bracketLink = p.locator('a[href*="/b/"]').first();
  if (await bracketLink.isVisible({ timeout: 3000 }).catch(() => false)) {
    const title = await bracketLink.textContent().catch(() => '');
    await bracketLink.click();
    await p.waitForLoadState('domcontentloaded');
    await p.waitForTimeout(1500);
    await shot(p, 'jordan_03_bracket');
    steps.push({ name: `open bracket "${title.trim().slice(0, 40)}"`, ok: true });
  } else {
    friction.push('No bracket links (/b/) visible on /browse');
    steps.push({ name: 'open a bracket', ok: false });
  }

  // Share button
  const shareBtn = p.locator('button:has-text("Share"), a:has-text("Share"), button:has-text("Copy")').first();
  const hasShare = await shareBtn.isVisible({ timeout: 2000 }).catch(() => false);
  steps.push({ name: 'share button visible', ok: hasShare });
  if (!hasShare) friction.push('No share button on bracket page');

  // Report button
  const reportBtn = p.locator('button:has-text("Report"), button:has-text("Flag")').first();
  const hasReport = await reportBtn.isVisible({ timeout: 1000 }).catch(() => false);
  steps.push({ name: 'report button visible', ok: hasReport });
  if (!hasReport) friction.push('No report/flag button on bracket page');

  await ctx.close();
});

// ─── Output ───────────────────────────────────────────────────────────────────
const allOk = results.every(r => r.ok);
const summary = {
  url: BASE_URL,
  timestamp: new Date().toISOString(),
  screenshotDir: SHOT_DIR,
  passed: results.filter(r => r.ok).length,
  total: results.length,
  personas: results,
};
console.log(JSON.stringify(summary, null, 2));

// Human-readable friction report
const lines = [
  `# Persona Walk — ${NOW}`,
  `URL: ${BASE_URL}`,
  `Passed: ${summary.passed}/${summary.total}`,
  '',
];
for (const r of results) {
  lines.push(`## ${r.persona} — ${r.ok ? '✅ PASS' : '❌ FAIL'}`);
  for (const s of r.steps) {
    lines.push(`  ${s.ok ? '✓' : '✗'} ${s.name}${s.note ? ' — ' + s.note : ''}`);
  }
  if (r.friction.length) {
    lines.push('  **Friction:**');
    for (const f of r.friction) lines.push(`  - ${f}`);
  }
  lines.push('');
}
lines.push(`Screenshots: ${SHOT_DIR}`);
const reportPath = join(SHOT_DIR, 'report.md');
writeFileSync(reportPath, lines.join('\n'));
process.stderr.write(`Report written to ${reportPath}\n`);

process.exit(allOk ? 0 : 1);
