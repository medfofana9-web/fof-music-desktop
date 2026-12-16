// Self-check for report-text.ts: node --experimental-strip-types ui/src/lib/report-text.check.ts
import { clean, signature, harmless } from './report-text.ts';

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
console.log('ok');
