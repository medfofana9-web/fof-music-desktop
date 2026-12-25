// Run: node src/lib/flow.check.ts
import assert from 'node:assert/strict';
import { arc, flowOrder, speedGap, type Traits } from './flow.ts';
assert(speedGap(75, 150) < 0.01 && speedGap(100, 100) === 0 && speedGap(100, 141) > 0.95);
assert(arc(0) < 0.25 && arc(0.75) > 0.99 && arc(1) < 0.7);
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const songs = Array.from({ length: 40 }, (_, i) => ({ video_id: `v${i}`, artists: `a${i % 9}` }));
const traits: Record<string, Traits> = Object.fromEntries(songs.map((s) => [s.video_id, { bpm: 80 + rnd() * 80, sure: 0.4, energy: rnd() }]));
const gap = (l: typeof songs) => l.slice(1).reduce((n, s, i) => n + speedGap(traits[s.video_id].bpm, traits[l[i].video_id].bpm), 0) / (l.length - 1);
const out = flowOrder(songs, traits);
assert.equal(new Set(out).size, 40);
assert(gap(out) < gap(songs) * 0.6, `closer in speed: ${gap(out)} from ${gap(songs)}`);
const mean = (l: typeof songs) => l.reduce((n, s) => n + traits[s.video_id].energy, 0) / l.length;
assert(mean(out.slice(0, 8)) < 0.4 && mean(out.slice(24, 34)) > 0.6, 'builds');
assert(out.filter((s, i) => i && s.artists === out[i - 1].artists).length <= 1);
assert.equal(flowOrder(songs, traits, songs[5])[0], songs[5]);
// Nothing measured yet: every song once, and artists still spread.
const blind = flowOrder([...songs].sort((a, b) => a.artists.localeCompare(b.artists)), {});
assert.equal(new Set(blind).size, 40);
assert(blind.filter((s, i) => i && s.artists === blind[i - 1].artists).length <= 1);
// The same song twice in a playlist stays twice.
assert.equal(flowOrder([songs[0], { ...songs[0] }, songs[1], songs[2]], traits).length, 4);
const t = performance.now();
flowOrder(Array.from({ length: 1000 }, (_, i) => ({ video_id: `v${i}`, artists: `a${i % 90}` })), traits);
assert(performance.now() - t < 1500, 'a thousand songs in good time');
console.log('ok');
