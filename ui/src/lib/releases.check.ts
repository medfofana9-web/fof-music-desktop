// Run: node src/lib/releases.check.ts
import assert from 'node:assert/strict';
import { mergeReleases, newness, releasesOf } from './releases.ts';
const al = (id: string, sub: string, kind = 'album') => ({ kind, id, title: id, subtitle: sub });
const me = { id: 'UC1', name: 'Meiway' };
const page = [
	{ title: 'Albums', items: [al('a26', '2026'), al('a25', 'Album • 2025'), al('a19', '2019')] },
	{ title: 'Singles & EPs', items: [al('s26b', 'Single • 2026'), al('s26a', '2026'), al('a26', '2026')] },
	{ title: 'Playlists', items: [al('p', '2026', 'playlist')] }
];
const got = releasesOf(page, me, 2026);
assert.deepEqual(got.map((r) => [r.item.id, r.type]), [['a26', 'Album'], ['a25', 'Album'], ['s26b', 'Single'], ['s26a', 'Single']]);
const now = new Date(2026, 11, 25, 1).getTime();
let list = mergeReleases([], got, undefined, now, 2026);
assert.deepEqual(list.map((r) => [r.item.id, r.found]), [['s26b', 0], ['a26', 0]], 'first look: what is out, not news');
assert.equal(mergeReleases(list, got, got.map((r) => r.item.id), now, 2026).length, 2);
const next = [{ ...got[0], item: { ...got[0].item, id: 'hit' } }, ...got];
list = mergeReleases(list, next, got.map((r) => r.item.id), now, 2026);
assert.equal(list[0].item.id, 'hit');
assert.equal(newness(list[0], now), 'New today');
assert.equal(newness(list[0], now + 3 * 864e5), 'New this week');
assert.equal(newness(list[1], now), '');
assert.equal(mergeReleases(list, [], [], now + 61 * 864e5, 2026).length, 2, 'old news leaves');
console.log('ok');
