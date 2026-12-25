// Set the Vibe: fetching what a sentence asks for (reading it and choosing are in vibe.ts).
import * as api from './api';
import type { SongItem } from './api';
import { names } from './fit';
import { radio, readAll } from './fit.svelte';
import { auth, bumpLibraryTrackCount, createLibraryPlaylist, library, noteSavedIn } from './player.svelte';
import { songKey } from './samesong';
import { likedSongs } from './suggest.svelte';
import { profile, welcome } from './taste.svelte';
import { choose, parseVibe, secondsOf, type Chosen, type Found, type Vibe } from './vibe';

/** Every song you have in playlists and hearts, and the playlist it is from. Read once a visit. */
let mine: { epoch: number; at: number; songs: Promise<{ songs: SongItem[]; from: Map<string, string> }> } | null = null;
export function ownSongs() {
	if (mine && mine.epoch === auth.epoch && Date.now() - mine.at < 15 * 60_000) return mine.songs;
	const read = (async () => {
		const lists = library.items.filter((p) => p.kind === 'playlist' && p.id !== api.ON_REPEAT_ID && p.id !== api.LIKED_MUSIC_ID).slice(0, 60);
		const from = new Map<string, string>();
		const songs: SongItem[] = [];
		const take = (rows: SongItem[], title: string) => {
			for (const s of rows) {
				const key = songKey(s) || s.video_id;
				if (api.isLocalId(s.video_id) || s.unavailable || from.has(key)) continue;
				from.set(key, title);
				songs.push(s);
			}
		};
		for (let i = 0; i < lists.length; i += 4) {
			const part = lists.slice(i, i + 4);
			const rows = await Promise.all(part.map((p) => readAll(p.id).catch(() => [] as SongItem[])));
			rows.forEach((r, k) => take(r, part[k].title));
		}
		take(await likedSongs(), 'Your library');
		return { songs, from };
	})();
	mine = { epoch: auth.epoch, at: Date.now(), songs: read };
	return read;
}

/** The first few playlists people made for these words, and their songs. */
async function listsFor(words: string, max: number): Promise<SongItem[][]> {
	const cards = await api.searchCards(words, 'playlists').catch(() => []);
	const pages = await Promise.all(
		cards.slice(0, max).map((c) =>
			api.getPlaylist(c.id).then(
				(p) => p.items,
				() => [] as SongItem[]
			)
		)
	);
	const lists = pages.filter((p) => p.length >= 5);
	if (lists.length) return lists;
	// No playlist for it: the songs a search finds, and what the first of them leads to.
	const hits = await api.search(words).catch(() => [] as SongItem[]);
	if (!hits.length) return [];
	return [hits.slice(0, 20), await radio(hits[0].video_id).catch(() => [] as SongItem[])].filter((l) => l.length);
}

export type Made = { vibe: Vibe; songs: (Chosen<SongItem> & { from: string })[]; secs: number };

export async function makeVibe(text: string): Promise<Made> {
	const [own, p] = await Promise.all([ownSongs(), profile().catch(() => null)]);
	const plays = new Map((p?.artists ?? []).map((a) => [a.name.toLowerCase(), a.score]));
	const top = Math.max(1, ...plays.values());
	const known = new Map<string, string>();
	for (const a of p?.artists ?? []) known.set(a.name.toLowerCase(), a.name);
	const seen = new Map<string, number>();
	for (const s of own.songs) for (const a of s.artists.split(/,|&/).map((x) => x.trim())) if (a) seen.set(a, (seen.get(a) ?? 0) + 1);
	// A name that is also an everyday word needs more than one song before it counts as a name.
	for (const [a, n] of seen) if (!known.has(a.toLowerCase()) && (n >= 3 || /\s/.test(a))) known.set(a.toLowerCase(), a);
	const vibe = parseVibe(text, [...known.values()]);

	// Named artists only: their own songs and what goes with them, not a playlist for a mood.
	const only = vibe.artists.length > 0 && !vibe.genres.length && !vibe.mood && !vibe.decade;
	const flat = vibe.shape === 'flat';
	const words = flat && vibe.energy !== 'mid' && !vibe.mood ? vibe.ask[vibe.energy] : vibe.ask.mid;
	const [mid, low, high, near] = await Promise.all([
		only ? [] : listsFor(words, flat ? 6 : 4),
		flat ? [] : listsFor(vibe.ask.low, 4),
		flat ? [] : listsFor(vibe.ask.high, 4),
		Promise.all(
			vibe.artists.slice(0, 3).map(async (a) => {
				const hits = await api.search(a).catch(() => [] as SongItem[]);
				const by = hits.filter((s) => names(s.artists).includes(a.toLowerCase())).slice(0, 15);
				return [by, by[0] ? await radio(by[0].video_id).catch(() => [] as SongItem[]) : []];
			})
		)
	]);
	const found: Found<SongItem> = { low, mid: [...mid, ...near.flat().filter((l) => l.length)], high, mine: own.songs };
	if (!found.low.length && !found.mid.length && !found.high.length) throw "YouTube didn't answer. Check your connection and try again.";
	const love = (s: SongItem) => Math.max(0, ...names(s.artists).map((a) => (plays.get(a) ?? 0) / top));
	const songs = choose(vibe, found, love, welcome).map((c) => ({ ...c, from: c.mine ? (own.from.get(songKey(c.song) || c.song.video_id) ?? '') : '' }));
	return { vibe, songs, secs: songs.reduce((n, c) => n + (secondsOf(c.song) || 210), 0) };
}

/** Keep it as a playlist. `step` hears how many are in. */
export async function saveVibe(title: string, songs: SongItem[], step: (n: number) => void): Promise<{ id: string; missed: number }> {
	const { id } = await createLibraryPlaylist(title, !auth.account?.signedIn);
	const epoch = auth.epoch;
	let missed = 0;
	for (let i = 0; i < songs.length; i++) {
		if (epoch !== auth.epoch) throw 'The account changed while it was being saved.';
		try {
			if (api.isLocalPlaylist(id)) await api.addToLocalPlaylist(id, [songs[i]]);
			else await api.addToPlaylist(id, songs[i].video_id);
			noteSavedIn(id, [songs[i].video_id]);
		} catch {
			missed++; // one song refused shouldn't sink the playlist
		}
		step(i + 1);
	}
	bumpLibraryTrackCount(id, songs.length - missed);
	return { id, missed };
}
