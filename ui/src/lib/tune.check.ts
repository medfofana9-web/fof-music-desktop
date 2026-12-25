// Run: node src/lib/tune.check.ts
import assert from 'node:assert/strict';
import { shapeOf } from './fit.ts';
import { belongs, doubles, rank, seedsOf, stranger, strays } from './tune.ts';
let id = 0;
const s = (title: string, artists: string, duration = '3:30') => ({ video_id: `v${++id}`, title, artists, duration });
const many = (n: number, a: string, t = 'song') => Array.from({ length: n }, (_, i) => s(`${a} ${t} ${i}`, a));

// Doubles: another upload goes, another take stays, and the copy that plays is the one kept.
const one = s('Eternel', 'Meiway'), two = s('Eternel (Official Video)', 'Meiway', '3:38'), live = s('Eternel', 'Meiway', '7:10');
assert.deepEqual(doubles([one, two, live], () => false).map((d) => [d.drop.video_id, d.stays.video_id]), [[two.video_id, one.video_id]]);
assert.equal(doubles([one, two], (x) => x === one)[0].drop, one);
assert.equal(doubles([s('أ', 'x'), s('ب', 'x')], () => false).length, 0);

const african = [...many(20, 'Meiway'), ...many(10, 'Magic System')];
const odd = s('Get It On Tonite', 'Montell Jordan');
const here = shapeOf([...african, odd]);
const rnb = { id: 'rnb', shape: shapeOf([...many(6, 'Montell Jordan'), ...many(20, '112')]) };
assert.deepEqual(strays([...african, odd], here, [rnb]).map((x) => [x.song, x.to]), [[odd, 'rnb']]);
assert.equal(strays([odd], here, [{ id: 'r', shape: shapeOf([odd, ...many(6, 'Montell Jordan')]) }]).length, 0, 'already there');
assert(stranger(odd, ['112', 'Usher', 'Joe', 'Tank', 'Ginuwine', 'Dru Hill'].flatMap((a) => many(2, a)), here));
assert(!stranger(odd, [...many(2, 'Magic System'), ...['a1', 'b1', 'c1', 'd1', 'e1'].flatMap((a) => many(1, a))], here));
assert(!stranger(odd, [], here), 'no radio is no proof');

// Belongs: hearted, in no playlist, and not better placed elsewhere.
const fresh = s('Miss Lolo', 'Meiway');
assert.deepEqual(belongs([african[0], fresh, odd, s('x', 'Drake')], here, [rnb], 5), [fresh]);
assert.equal(belongs([fresh], here, [{ id: 'o', shape: shapeOf([fresh, ...many(3, 'z')]) }], 5).length, 0);

// Suggestions: what several songs lead to, by artists you play, never what is there already.
const shared = s('Shared', 'Alpha Blondy'), single = s('Single', 'Somebody'), loved = s('Loved', 'Burna Boy');
const taste = { artists: { 'burna boy': 1 }, liked: new Set<string>(), heard: new Set<string>() };
const got = rank([{ song: african[0], similar: [single, african[1], loved, shared] }, { song: african[21], similar: [shared, s('Meiway song 3 (Official Video)', 'Meiway')] }], here, taste, () => true, 10);
assert.deepEqual(new Set(got.map((g) => g.song.title)), new Set(['Shared', 'Loved', 'Single']));
assert.equal(got.at(-1)!.song, single);
assert.equal(got.find((g) => g.song === loved)!.why, 'You play Burna Boy a lot');
assert.equal(got.find((g) => g.song === shared)!.why, 'Close to 2 songs here');
assert.equal(rank([{ song: african[0], similar: many(9, 'Drake') }], here, taste, () => true, 10).length, 2, 'two per artist');
const plays = (x: { video_id: string }) => (x === african[25] ? 50 : 0);
const seeds = seedsOf(african, here, plays, 0, 4);
assert(seeds.includes(african[25]) && new Set(seeds).size === 4);
assert(seedsOf(african, here, plays, 1, 4).every((x) => !seeds.includes(x)), 'another turn, other songs');
assert.equal(seedsOf(african.slice(0, 2), here, plays, 3, 4).length, 2, 'a short list starts over');
assert(!seedsOf([...african, odd], here, plays, 0, 4).includes(odd));
assert.equal(seedsOf(['a', 'b', 'c'].map((x) => s('t', x)), shapeOf(['a', 'b', 'c'].map((x) => s('t', x))), plays, 0, 4).length, 3);
console.log('ok');
