// Self-check for report-text.ts: node --experimental-strip-types ui/src/lib/report-text.check.ts
import { clean, signature, harmless, handled, reloadNoise } from './report-text.ts';

function eq(a: unknown, b: unknown, what: string) {
	if (a !== b) throw new Error(`FAIL: ${what}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`);
}

eq(clean('GET https://rr1.googlevideo.com/videoplayback?sig=abc&ip=1.2.3.4 failed'), 'GET https://rr1.googlevideo.com/videoplayback failed', 'query dropped');
eq(clean('signed in as med@example.com'), 'signed in as <email>', 'email blanked');
eq(clean('could not load FOFURL:aHR0cHM6Ly9leGFtcGxlLmNvbS9hLm1wMw now'), 'could not load <song> now', 'song id blanked');
eq(signature('playback', 'No playable stream for dQw4w9WgXcQ after 3 tries'), signature('playback', 'No playable stream for kJQP7kiw5Fk after 5 tries'), 'same problem, other song');
eq(signature('playback', 'No playable stream'), 'playback:No playable stream', 'plain words untouched');
eq(harmless('ResizeObserver loop limit exceeded', true), true, 'browser noise');
eq(harmless('Load failed', false), true, 'offline failure');
eq(harmless('Load failed', true), false, 'online failure counts');
for (const id of ['dQw4w9WgXcQ', 'yPYZpwSpKmA', '-abcdefghi_']) {
	eq(clean(`YouTube would not serve ${id} without an account. Sign in from the account menu.`), 'YouTube would not serve <song> without an account. Sign in from the account menu.', 'song id blanked, digit or not');
	eq(clean(`no client could resolve a playable stream for ${id}`), 'no client could resolve a playable stream for <song>', 'song id blanked');
}
eq(clean('would not serve anything at all'), 'would not serve anything at all', 'plain words kept');
const at = '/Users/runner/.cargo/registry/src/index.crates.io-1949cf8c6b5b557f/rustypipe-0.11.4/src/util/visitor_data.rs:113 (thread tokio-rt-worker)';
eq(handled(at), true, 'a panic the core caught');
eq(handled(clean(at)), true, 'also once cleaned');
eq(handled('src/state.rs:12 (thread tokio-rt-worker)'), false, 'any other panic counts');
eq(reloadNoise('Importing a module script failed.'), true, 'a page part cut off');
eq(reloadNoise('undefined is not an object'), false, 'an ordinary error');
console.log('ok');
