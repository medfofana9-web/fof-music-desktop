// Which playlists a song fits: the scoring on its own, so fit.check.ts can run it in Node.
import { songKey } from './samesong.ts';

type Row = { video_id: string; title: string; artists: string; duration?: string | null };

/** What is kept of a playlist: how many of its songs each artist is on, and its songs' keys. */
export type Shape = { n: number; artists: Record<string, number>; keys: string[] };

/** The names on a song's artist line, lower case. */
export const names = (artists: string | undefined): string[] => [
	...new Set(
		(artists ?? '')
			.split(/,|&| x | feat\.? | ft\.? |•/i)
			.map((a) => a.trim().toLowerCase())
			.filter(Boolean)
	)
];

export function shapeOf(songs: readonly Row[]): Shape {
	const artists: Record<string, number> = Object.create(null);
	for (const s of songs) for (const a of names(s.artists)) artists[a] = (artists[a] ?? 0) + 1;
	return { n: songs.length, artists: { ...artists }, keys: [...new Set(songs.map(songKey).filter(Boolean))] };
}

const count = (o: Record<string, number>, k: string) => (Object.hasOwn(o, k) ? o[k] : 0);

export type Score = { score: number; same: number; like: number };

/** How well `song` sits in a playlist, or null when it doesn't (or is already in it). `similar` is
 *  the song's radio. A playlist is judged by the share of it that is like the song as well as by the
 *  number, so a 500-song list of everything doesn't win every time. */
export function fit(song: Row, similar: readonly Row[], shape: Shape): Score | null {
	if (shape.n < 3) return null;
	const key = songKey(song);
	if (key && shape.keys.includes(key)) return null;
	const own = names(song.artists);
	const near = new Map<string, number>();
	for (const s of similar) for (const a of names(s.artists)) near.set(a, (near.get(a) ?? 0) + 1);
	const same = own.reduce((n, a) => Math.max(n, count(shape.artists, a)), 0);
	let like = same;
	for (const a of near.keys()) if (!own.includes(a)) like += count(shape.artists, a);
	like = Math.min(like, shape.n);
	const share = like / shape.n;
	// Two songs by the artist say enough; otherwise a real part of the playlist has to be like it.
	if (!(same >= 2 && share >= 0.02) && !(like >= 4 && share >= 0.12)) return null;
	return { score: share * 2 + Math.log2(1 + same) * 0.35 + Math.log2(1 + like) * 0.12, same, like };
}
