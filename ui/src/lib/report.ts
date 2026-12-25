// Problem reports. When something breaks that shouldn't (a crash, a song that won't play, a frozen
// screen), FOF Music sends a short note to the cloud. The hourly check (.github/workflows/health.yml)
// turns new notes into GitHub issues, and the nightly fix works through them.
//
// A note holds only what went wrong and where: never songs, logins, keys or full links. Crashes
// that end the app are picked up on the next launch (src-tauri/src/crashreport.rs).
import { invoke } from '@tauri-apps/api/core';
import { platform } from './platform.svelte';
import { sendReports } from './fof.svelte';
import { logUi } from './errlog';
import { clean, signature, harmless, handled, reloadNoise } from './report-text';

type Row = {
	kind: string; message: string; detail: string; sig: string; route: string; version: string;
	platform: string; online: boolean; signed_in: boolean; ua: string;
};

const MAX = 25;
const STORE = 'fof-report-queue';
const seen = new Set<string>();
let queue: Row[] = [];
let sent = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

const where = () => (platform.isPhone ? 'fof-iphone' : 'fof-mac');
// Downloaded iPhone screens name their own commit (fof-ios-ui.yml); the rest, the build they came in.
const version = () => String(import.meta.env.VITE_FOF_SCREENS || import.meta.env.VITE_FOF_BUILD || 'dev').slice(0, 12);

/** The simulator checks on GitHub (fof-ios.yml), where YouTube refuses to play, and a developer's
 *  browser. Remembered, because the simulator can pick up the published screens halfway through. */
function testRun() {
	const KEY = 'fof-test-run';
	try {
		if (import.meta.env.VITE_FOF_TEST) localStorage.setItem(KEY, '1');
		return import.meta.env.DEV || !!import.meta.env.VITE_FOF_TEST || localStorage.getItem(KEY) === '1';
	} catch {
		return import.meta.env.DEV || !!import.meta.env.VITE_FOF_TEST;
	}
}

function save() {
	try { localStorage.setItem(STORE, JSON.stringify(queue.slice(0, MAX))); } catch { /* full or private */ }
}

/** kind: crash | hang | promise | playback | skipped | other. Each problem goes once per launch. */
export function report(kind: string, message: unknown, detail: unknown = '') {
	try {
		const msg = clean(message || 'Unknown problem');
		if (harmless(msg, navigator.onLine) || testRun()) return;
		const sig = signature(kind, msg);
		if (seen.has(sig) || sent + queue.length >= MAX) return;
		seen.add(sig);
		logUi('warn', `problem report ${kind}: ${msg}`);
		queue.push({
			kind, message: msg, detail: clean(detail), sig,
			route: clean(location.pathname.split('/').filter(Boolean)[0] ?? '').slice(0, 60),
			version: version(), platform: where(), online: navigator.onLine, signed_in: false,
			ua: navigator.userAgent.slice(0, 160)
		});
		save();
		clearTimeout(timer);
		timer = setTimeout(flush, 4000);
	} catch { /* reporting must never break anything */ }
}

async function flush() {
	if (!queue.length || !navigator.onLine) return;
	const batch = queue.splice(0, queue.length);
	try {
		await sendReports(batch);
		sent += batch.length;
		save();
	} catch (e) {
		// A missing table or a refused row will not get better by retrying.
		if (!/app_reports|relation|schema cache|permission|row-level/i.test(String((e as Error)?.message))) queue.unshift(...batch);
		save();
	}
}

/** Start once, early. Picks up notes left by the last run, including a crash. */
export function startReports() {
	if (testRun()) return;
	try { queue = JSON.parse(localStorage.getItem(STORE) || '[]').slice(0, MAX); } catch { queue = []; }
	for (const r of queue) seen.add(r.sig);
	addEventListener('error', (e) => {
		const t = e.target as HTMLElement | null;
		if (t && t !== (window as unknown) && t.tagName) return; // a missing picture is not a problem
		report('crash', e.message || 'Error', `${e.filename || ''}:${e.lineno || ''}:${e.colno || ''}\n${e.error?.stack || ''}`);
	}, true);
	addEventListener('unhandledrejection', (e) => {
		const r = e.reason;
		const send = () => report('promise', r?.message || String(r), r?.stack || '');
		// A reload under way takes this timer with it.
		if (reloadNoise(String(r?.message || r))) setTimeout(send, 5000);
		else send();
	});
	addEventListener('online', flush);
	addEventListener('pagehide', flush);
	invoke<{ kind: string; message: string; detail: string }[]>('take_crash_reports')
		.then((notes) => notes.filter((n) => !handled(n.detail)).forEach((n) => report(n.kind, n.message, n.detail)))
		.catch(() => { /* an older app core without crash notes */ });
	// Send what the last run left, once the app has settled.
	setTimeout(flush, 20000);
}
