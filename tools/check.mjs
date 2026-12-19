// Автопроверка: открывает игру в Edge (без окна), собирает ошибки консоли и делает скриншот.
// Пример: node tools/check.mjs --url "http://localhost:5173/?autostart" --wait 8000 --shot out.png --eval "window.__game.fps"
import { chromium } from 'playwright-core';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => {
  if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
  return acc;
}, []));

const url = args.url ?? 'http://localhost:5173/';
const wait = Number(args.wait ?? 8000);
const mobile = !!args.mobile;

const browser = await chromium.launch({
  channel: args.browser ?? 'msedge',
  headless: !args.headed,
  args: ['--enable-unsafe-webgpu', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-features=Vulkan'],
});
const ctx = await browser.newContext(mobile
  ? { viewport: { width: 400, height: 860 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
  : { viewport: { width: Number(args.w ?? 1400), height: Number(args.h ?? 860) } });
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => {
  const t = m.type();
  if (t === 'error' || t === 'warning' || (t === 'info' && m.text().includes('['))) logs.push(`[${t}] ${m.text()}`);
});
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}\n${e.stack ?? ''}`));

await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(wait);

for (const step of [].concat(args.eval ?? [])) {
  try {
    const r = await page.evaluate(step);
    console.log('eval →', typeof r === 'string' ? r : JSON.stringify(r));
  } catch (e) { logs.push(`[eval-error] ${e.message}`); }
}
if (args.after) await page.waitForTimeout(Number(args.after));
if (args.eval2) {
  try { console.log('eval2 →', JSON.stringify(await page.evaluate(args.eval2))); } catch (e) { logs.push(`[eval2-error] ${e.message}`); }
}
if (args.after2) await page.waitForTimeout(Number(args.after2));
if (args.shot) await page.screenshot({ path: args.shot });
console.log('--- console ---');
console.log(logs.length ? [...new Set(logs)].slice(0, 40).join('\n') : '(чисто)');
await browser.close();
