// Run against FOF_UI_MOCK=1 pnpm dev. Playwright is installed externally like ui-shots.mjs.
// Uses synthetic metadata only, blocks all external network requests.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
const url = process.env.BASE_URL || 'http://127.0.0.1:5183';
try {
	const context = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, colorScheme: 'dark' });
	await context.addInitScript(() => { window.__FOF_PLATFORM__ = 'ios'; });
	await context.route('**/*', route => new URL(route.request().url()).origin === url ? route.continue() : route.abort());
	const page = await context.newPage();
	const errors = [];
	page.on('pageerror', e => errors.push(e.message));
	await page.goto(url, { waitUntil: 'domcontentloaded' });
	await page.getByRole('button', { name: 'Open player' }).first().waitFor({ timeout: 60000 });
	await page.evaluate(() => {
		const ipc = window.__TAURI_INTERNALS__;
		const original = ipc.invoke.bind(ipc);
		const track = (videoId, artists, title, status = 'done') => ({ videoId, artists, title, status, album: 'Example album', duration: '3:00', thumbnail: '', art: '', bytes: status === 'done' ? 1234 : 0, manual: true, error: '' });
		window.__artistTestCalls = [];
		window.__artistTestTracks = [
			track('local-test-a', 'Nova Reyes', 'Alpha'), track('local-test-b', 'Guest & Nova Reyes', 'Beta'),
			track('local-test-a', 'Nova Reyes', 'Alpha'), track('local-test-c', 'Nova Reyes', 'Not downloaded', 'queued'),
			track('local-test-d', 'Nova Reyes', 'Failed download', 'failed'),
			track('local-test-e', 'Nova Reyes Jr.', 'Wrong artist'), track('local-test-f', 'Other Artist', 'Other track')
		];
		ipc.invoke = async (cmd, args) => {
			window.__artistTestCalls.push({cmd, args});
			if (cmd === 'yt_offline_state') return { tracks: window.__artistTestTracks, collections: [], prefs: { keepLibrary: false, wifiOnly: true, capBytes: 0 }, active: [], waiting: '', bytes: 100 };
			if (cmd === 'get_local_library') return { folders: [], albums: [], artists: [], songs: [{video_id:'LOCAL:fixture', artists:'Nova Reyes', title:'Gamma'}], removed: [] };
			if (cmd === 'fof_offline_list') return { items: [], bytes: 0, legacyBytes: 0 };
			if (cmd === 'add_to_queue') return null;
			return original(cmd, args);
		};
	});
	await page.locator('[data-phone-mini] .marquee').click();
	console.log('opened player');
	const shortcut = page.getByRole('button', { name: 'Artist songs in your library', exact: true });
	await shortcut.click();
	console.log('opened artist library');
	await page.getByRole('button', { name: 'On this iPhone', exact: true }).click();
	await page.getByText('On this iPhone · 3 songs', { exact: true }).waitFor();
	const heading = page.getByRole('heading', { name: 'Nova Reyes', exact: true });
	await heading.waitFor();
	for (const title of ['Alpha','Beta','Gamma']) await page.getByRole('button', { name: RegExp(title) }).first().waitFor();
	for (const title of ['Not downloaded','Failed download','Wrong artist','Other track']) assert.equal(await page.getByText(title, { exact: true }).count(), 0);
	assert.equal(await page.getByRole('button', { name: 'Artist radio', exact: true }).count(), 1);
	assert.equal(await page.evaluate(() => window.__artistTestCalls.filter(c => c.cmd === 'start_radio').length), 0);
	if (process.env.ARTIST_SCREENSHOT) await page.screenshot({ path: process.env.ARTIST_SCREENSHOT });
	await page.getByRole('button', { name: 'Add Alpha to queue', exact: true }).click();
	const queue = await page.evaluate(() => window.__artistTestCalls.find(c => c.cmd === 'add_to_queue'));
	assert.equal(queue.args.items[0].video_id, 'local-test-a');
	await page.getByRole('button', { name: 'Shuffle artist songs' }).click();
	const shuffle = await page.evaluate(() => window.__artistTestCalls.filter(c => c.cmd === 'play_playlist').at(-1));
	assert.equal(shuffle.args.shuffle, true); assert.equal(shuffle.args.start, null); assert.equal(shuffle.args.dynamic, false);
	assert.deepEqual(shuffle.args.items.map(s=>s.video_id), ['local-test-a','local-test-b','LOCAL:fixture']);
	await page.getByRole('button', { name: 'Play artist songs' }).click();
	const play = await page.evaluate(() => window.__artistTestCalls.filter(c => c.cmd === 'play_playlist').at(-1));
	assert.equal(play.args.start, 0);
	// Switch artist while the panel is open. No stale list or remote recommendation.
	await page.evaluate(() => window.__FOF_MOCK_EMIT__('now-playing', {videoId:'other', title:'Other', artists:'Other Artist', streamClient:'WEB_REMIX'}));
	await page.getByText('On this iPhone · 1 song', { exact: true }).waitFor();
	await page.getByText('Other track', { exact: true }).waitFor();
	await page.evaluate(() => window.__FOF_MOCK_EMIT__('now-playing', {videoId:'none', title:'No song', artists:'Nobody', streamClient:'WEB_REMIX'}));
	await page.getByText('No songs by this artist are downloaded on this iPhone.').waitFor();
	assert.equal(await page.getByRole('button', {name:'Play artist songs'}).isDisabled(), true);
	await shortcut.click();
	assert.equal(await shortcut.getAttribute('aria-pressed'), 'false');
	await shortcut.click();
	await page.getByRole('button', { name: 'On this iPhone', exact: true }).click();
	await page.getByText('On this iPhone · 0 songs', {exact:true}).waitFor();
	await page.setViewportSize({width:852,height:393});
	await page.getByRole('button', { name: 'Artist songs in your library', exact: true }).waitFor();
	await page.getByText('On this iPhone · 0 songs', {exact:true}).waitFor();
	await page.evaluate(() => window.__FOF_MOCK_EMIT__('now-playing', {videoId:'FOFURL:spoken', title:'Spoken word', artists:'Nobody', streamClient:'FOFURL', isEpisode:true}));
	await page.getByRole('button', { name: 'Artist songs in your library', exact: true }).waitFor({state:'hidden'});
	assert.deepEqual(errors, []);
	console.log('PASS iPhone artist library: one tap, device-only rows, play, shuffle, queue, artist change, empty state, toggle, landscape, no page errors');
	await context.close();
} finally { await browser.close(); }
