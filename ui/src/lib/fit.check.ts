// Run: node src/lib/fit.check.ts
import assert from 'node:assert/strict';
import { fit, names, shapeOf } from './fit.ts';
let id = 0;
const s = (title: string, artists: string) => ({ video_id: `v${++id}`, title, artists });
const many = (n: number, a: string) => Array.from({ length: n }, (_, i) => s(`${a} song ${i}`, a));

const song = s('Miss Lolo', 'Meiway');
const radio = [...many(3, 'Magic System'), ...many(3, 'Alpha Blondy'), ...many(2, 'Awilo Longomba')];
const african = shapeOf([...many(6, 'Meiway'), ...many(20, 'Magic System'), ...many(10, 'Awilo Longomba')]);
const near = shapeOf([...many(8, 'Alpha Blondy'), ...many(20, 'Sona Jobarteh')]);
const rap = shapeOf(many(80, 'Jadakiss'));

const a = fit(song, radio, african)!, b = fit(song, radio, near)!;
assert(a.same === 6 && a.like === 36 && a.score > b.score);
assert(b.same === 0 && b.like === 8);
assert.equal(fit(song, radio, rap), null, 'nothing alike: no suggestion');
// Already there, even as another upload of it.
assert.equal(fit(song, radio, shapeOf([...many(6, 'Meiway'), s('Miss Lolo (Official Video)', 'Meiway')])), null);
// A big list of everything with one stray song by the artist is not a fit.
assert.equal(fit(song, radio, shapeOf([...many(1, 'Meiway'), ...many(300, 'Drake')])), null);
// No radio (offline): the artist alone still answers.
assert(fit(song, [], african));
// A focused list beats a huge mixed one with the same number by the artist.
assert(fit(song, radio, shapeOf(many(6, 'Meiway')))!.score > fit(song, radio, shapeOf([...many(6, 'Meiway'), ...many(200, 'Drake')]))!.score);
// Names in any script, and names an object already has.
assert.deepEqual(names('مشاري العفاسي, Burna Boy & Wizkid'), ['مشاري العفاسي', 'burna boy', 'wizkid']);
assert.equal(fit(s('x', 'constructor'), [], shapeOf(many(5, 'Drake'))), null);
console.log('ok');
