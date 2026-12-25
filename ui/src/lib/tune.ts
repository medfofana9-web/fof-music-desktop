// Playlist Tune-Up and the song suggestions, on their own so tune.check.ts can run them in Node.
import { names, fit, type Shape } from './fit.ts';
import { sameLength, songKey } from './samesong.ts';

type Row = { video_id: string; title: string; artists: string; duration?: string | null; unavailable?: boolean };
export type Other = { id: string; shape: Shape };

const share = (shape: Shape, song: Row) => {
	const n = Math.max(0, ...names(song.artists).map((a) => (Object.hasOwn(shape.artists, a) ? shape.artists[a] : 0)));
	return { n, part: shape.n ? n / shape.n : 0 };
};

/** Copies of a song already in the list. The one that plays stays; otherwise the first. */
export function doubles<T extends Row>(songs: readonly T[], dead: (s: T) => boolean): { drop: T; stays: T }[] {
	const groups = new Map<string, T[][]>();
	const out: { drop: T; stays: T }[] = [];
	for (const s of songs) {
		const key = songKey(s) || `#${s.video_id}`;
		const takes = groups.get(key) ?? groups.set(key, []).get(key)!;
		const take = takes.find((g) => g[0].video_id === s.video_id || sameLength(g[0], s));
		if (take) take.push(s);
		else takes.push([s]);
	}
	for (const takes of groups.values())
		for (const g of takes) {
			if (g.length < 2) continue;
			const stays = g.find((s) => !dead(s)) ?? g[0];
			for (const s of g) if (s !== stays) out.push({ drop: s, stays });
		}
	return out;
}

/** Songs whose artist is a stranger here and at home in another playlist. Only candidates: the
 *  song's radio has the last word (`stranger`). */
export function strays<T extends Row>(songs: readonly T[], shape: Shape, others: readonly Other[]): { song: T; to: string }[] {
	if (shape.n < 12) return [];
	const out: { song: T; to: string; by: number }[] = [];
	for (const song of songs) {
		if (share(shape, song).n > 1) continue;
		const key = songKey(song);
		let best: { id: string; by: number } | null = null;
		let held = false;
		for (const o of others) {
			if (key && o.shape.keys.includes(key)) held = true;
			const { n, part } = share(o.shape, song);
			if (n >= 3 && part >= 0.08 && (!best || part > best.by)) best = { id: o.id, by: part };
		}
		if (best && !held) out.push({ song, to: best.id, by: best.by });
	}
	return out.sort((a, b) => b.by - a.by);
}

/** Its radio has next to nothing in common with this playlist. No radio is no proof. */
export function stranger(song: Row, similar: readonly Row[], shape: Shape): boolean {
	const near = new Set(similar.flatMap((s) => names(s.artists)));
	if (near.size < 5) return false;
	for (const a of names(song.artists)) near.delete(a);
	let like = 0;
	for (const a of near) if (Object.hasOwn(shape.artists, a)) like += shape.artists[a];
	return like / shape.n < 0.04;
}

/** Hearted songs that sit well in this list and are in no playlist yet, best first. */
export function belongs<T extends Row>(liked: readonly T[], shape: Shape, others: readonly Other[], max: number): T[] {
	const taken = new Set(others.flatMap((o) => o.shape.keys));
	const seen = new Set<string>();
	const perArtist = new Map<string, number>();
	return liked
		.flatMap((song) => {
			const key = songKey(song);
			if (!key || taken.has(key) || seen.has(key)) return [];
			seen.add(key);
			const f = fit(song, [], shape);
			// Enough of the playlist is this artist, and no other playlist is more theirs.
			const here = share(shape, song);
			if (!f || here.n < 3 || here.part < 0.05 || others.some((o) => share(o.shape, song).part > here.part * 1.5)) return [];
			return [{ song, score: f.score }];
		})
		.sort((a, b) => b.score - a.score)
		.filter(({ song }) => {
			const a = names(song.artists)[0];
			const n = (perArtist.get(a) ?? 0) + 1;
			perArtist.set(a, n);
			return n <= 2;
		})
		.slice(0, max)
		.map((x) => x.song);
}

// --- new songs for a playlist ------------------------------------------------------------------

export type Seed<T> = { song: T; similar: readonly T[] };
export type Taste = {
	/** Artist (lower case) → how much you play them, 0 to 1. */
	artists: Record<string, number>;
	/** Artists you have hearted songs by. */
	liked: Set<string>;
	/** Songs you play already. */
	heard: Set<string>;
};
export type Pick<T> = { song: T; why: string; score: number };

/** Which of a playlist's songs to ask about: the ones you play most, then its main artists', so the
 *  answer is both yours and the playlist's. `turn` moves on to others. */
export function seedsOf<T extends Row>(songs: readonly T[], shape: Shape, plays: (s: T) => number, turn: number, n = 6): T[] {
	const score = (s: T) => Math.log2(1 + plays(s)) * 1.2 + share(shape, s).part * 6;
	const ranked = songs.map((s, i) => ({ s, w: score(s) - i * 1e-4 })).sort((a, b) => b.w - a.w);
	const out: T[] = [];
	const passed = new Set<T>();
	const used = new Map<string, number>();
	let skip = turn * n;
	for (let cap = 1; out.length < n && cap <= 40; cap++)
		for (const { s } of ranked) {
			if (out.length >= n) break;
			const a = names(s.artists)[0] ?? '';
			// A stranger you never play says little about the playlist: only when there is nobody else.
			if (cap < 3 && share(shape, s).n <= 1 && !plays(s)) continue;
			if (passed.has(s) || (used.get(a) ?? 0) >= cap) continue;
			used.set(a, (used.get(a) ?? 0) + 1);
			passed.add(s);
			if (skip-- > 0) continue;
			out.push(s);
		}
	return out.length ? out : ranked.slice(0, n).map((r) => r.s);
}

/** Songs that are not in the playlist, by how well they suit it and you. A song several of its
 *  songs lead to beats one that a single one does. */
export function rank<T extends Row>(seeds: readonly Seed<T>[], shape: Shape, taste: Taste, keep: (s: T) => boolean, max: number): Pick<T>[] {
	const inside = new Set(shape.keys);
	const found = new Map<string, { song: T; from: T[]; near: number }>();
	for (const { song: seed, similar } of seeds) {
		const mine = new Set<string>();
		similar.forEach((s, i) => {
			const key = songKey(s) || s.video_id;
			if (inside.has(key) || mine.has(key) || s.video_id === seed.video_id || !keep(s)) return;
			mine.add(key);
			const f = found.get(key) ?? { song: s, from: [], near: 0 };
			f.from.push(seed);
			f.near += 1 / (1 + i / 12);
			found.set(key, f);
		});
	}
	const list = [...found.values()].map(({ song, from, near }) => {
		const own = names(song.artists);
		const here = share(shape, song);
		const love = Math.max(0, ...own.map((a) => (Object.hasOwn(taste.artists, a) ? taste.artists[a] : 0)));
		const heart = own.some((a) => taste.liked.has(a));
		const score =
			near * 1.5 + (from.length - 1) * 0.8 + Math.min(1.4, here.part * 6) + love * 1.6 + (heart ? 0.5 : 0) - (taste.heard.has(song.video_id) ? 1 : 0);
		const lead = song.artists.split(/,|&/)[0].trim();
		const why =
			love >= 0.25 ? `You play ${lead} a lot`
			: from.length >= 2 ? `Close to ${from.length} songs here`
			: heart ? `You like ${lead}`
			: here.n >= 3 ? `${here.n} songs by ${lead} here`
			: `Goes with ${from[0].title}`;
		return { song, why, score };
	});
	list.sort((a, b) => b.score - a.score);
	const per = new Map<string, number>();
	const out: Pick<T>[] = [];
	for (const p of list) {
		const a = names(p.song.artists)[0] ?? '';
		if ((per.get(a) ?? 0) >= 2) continue;
		per.set(a, (per.get(a) ?? 0) + 1);
		out.push(p);
		if (out.length >= max) break;
	}
	return out;
}
