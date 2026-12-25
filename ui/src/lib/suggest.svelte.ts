// New songs for a playlist, from what is in it and from how you listen (ranking in tune.ts).
import * as api from './api';
import type { SongItem } from './api';
import { names, shapeOf } from './fit';
import { radio, readAll } from './fit.svelte';
import { auth } from './player.svelte';
import { profile, welcome } from './taste.svelte';
import { rank, seedsOf, type Pick, type Taste } from './tune';

let liked: { epoch: number; at: number; songs: Promise<SongItem[]> } | null = null;
/** Liked Music, read once and kept for a while. */
export function likedSongs(): Promise<SongItem[]> {
	if (liked && liked.epoch === auth.epoch && Date.now() - liked.at < 10 * 60_000) return liked.songs;
	const songs = readAll(api.LIKED_MUSIC_ID);
	const mine = { epoch: auth.epoch, at: Date.now(), songs: songs.catch(() => [] as SongItem[]) };
	songs.catch(() => liked === mine && (liked = null));
	liked = mine;
	return mine.songs;
}

async function you(): Promise<{ taste: Taste; plays: Map<string, number> }> {
	const [p, hearts] = await Promise.all([profile().catch(() => null), likedSongs()]);
	const top = Math.max(1, p?.artists[0]?.score ?? 1);
	const plays = new Map<string, number>();
	for (const t of p?.allTime ?? []) plays.set(t.song.video_id, t.plays);
	for (const t of p?.recent ?? []) plays.set(t.song.video_id, (plays.get(t.song.video_id) ?? 0) + 2 * t.plays);
	const hearted = new Map<string, number>();
	for (const s of hearts) for (const a of names(s.artists)) hearted.set(a, (hearted.get(a) ?? 0) + 1);
	return {
		plays,
		taste: {
			artists: Object.fromEntries((p?.artists ?? []).map((a) => [a.name.toLowerCase(), a.score / top])),
			liked: new Set([...hearted].filter(([, n]) => n >= 2).map(([a]) => a)),
			heard: p?.heard ?? new Set()
		}
	};
}

/** `max` songs this playlist doesn't have, best first. `turn` asks about other songs of it, and
 *  `skip` holds the ones shown already. */
export async function songsFor(songs: readonly SongItem[], opts: { turn?: number; skip?: ReadonlySet<string>; max?: number } = {}): Promise<Pick<SongItem>[]> {
	const real = songs.filter((s) => !api.isLocalId(s.video_id));
	if (!real.length) return [];
	const { taste, plays } = await you();
	const shape = shapeOf(songs);
	const seeds = seedsOf(real, shape, (s) => plays.get(s.video_id) ?? 0, opts.turn ?? 0);
	const asked = await Promise.allSettled(seeds.map((s) => radio(s.video_id)));
	const answers = asked.flatMap((a, i) => (a.status === 'fulfilled' && a.value.length ? [{ song: seeds[i], similar: a.value }] : []));
	// Not one answer is a dead connection, not a playlist nothing goes with.
	if (!answers.length) {
		const bad = asked.find((a) => a.status === 'rejected');
		if (bad) throw bad.reason;
	}
	return rank(answers, shape, taste, (s) => welcome(s) && !opts.skip?.has(s.video_id), opts.max ?? 10);
}
