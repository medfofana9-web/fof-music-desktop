// Screenshots of the UI running on sample data (FOF_UI_MOCK=1, src/dev/), for previews: the iPhone
// layout at iPhone size and the Mac window, dark mode. Usage, with the mock dev server running:
//   node scripts/ui-shots.mjs <base-url> <out-dir>
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const [base = 'http://localhost:5183', out = 'shots'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();

async function shoot(name, ctxOpts, path, setup) {
	const ctx = await browser.newContext({ colorScheme: 'dark', ...ctxOpts });
	if (setup) await ctx.addInitScript(setup);
	const page = await ctx.newPage();
	page.on('pageerror', (e) => console.log(`[${name}] page error: ${e.message}`));
	await page.goto(base + path, { waitUntil: 'networkidle' });
	await page.waitForTimeout(3500);
	await page.screenshot({ path: `${out}/${name}.png` });
	console.log(`shot ${name}`);
	await ctx.close();
}

const phone = { viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
const ios = () => {
	window.__FOF_PLATFORM__ = 'ios';
};
const mac = { viewport: { width: 1280, height: 820 }, deviceScaleFactor: 2 };

await shoot('phone-home', phone, '/', ios);
await shoot('phone-library', phone, '/library', ios);
await shoot('phone-search', phone, '/search', ios);
await shoot('mac-home', mac, '/');
await shoot('mac-library', mac, '/library');
await browser.close();
