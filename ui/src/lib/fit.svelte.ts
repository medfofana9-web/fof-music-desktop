// Best fits: which of your playlists a song belongs in (scoring in fit.ts). It compares the song's
// artist and its YouTube Music radio with what each playlist already holds. Only suggests: nothing
// is ever added here.
import * as api from './api';
import type { BrowseItem, SongItem } from './api';
import { fit, shapeOf, type Shape } from './fit';
import { songKey } from './samesong';
import { addSongsToPlaylist, auth, library, savedIn, ui } from './player.svelte';

export type Fit = { playlist: BrowseItem; why: string };

const KEY = 'fof:fit:v2';
const WEEK = 7 * 864e5;
/** Songs read per playlist: what it is like, and which songs it has (`holding`). */
const READ = 2000;
type Kept = Shape & { sub: string; at: number };

const own = () =>
	library.items.filter(
		(p) => p.kind === 'playlist' && p.id !== api.ON_REPEAT_ID && p.id !== api.LIKED_MUSIC_ID && !savedIn.readOnly.includes(p.id)
	);

let kept: Record<string, Kept> = {};
/** The songs' keys per playlist as sets: `holding` runs for every row on screen. */
let has: Record<string, Set<string>> = {};
const index = () => (has = Object.fromEntries(Object.entries(kept).map(([id, k]) => [id, new Set(k.keys)])));
let keptFor = -1;
function read() {
	if (keptFor === auth.epoch) return;
	keptFor = auth.epoch;
	try {
		kept = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
	} catch {
		kept = {};
	}
	index();
}
function keep() {
	try {
		localStorage.setItem(KEY, JSON.stringify(kept));
	} catch {
		/* storage full: read again next launch */
	}
}

/** Every song of a playlist, `READ` at most. */
export async function readAll(id: string): Promise<SongItem[]> {
	const page = await api.getPlaylist(id);
	const songs = [...page.items];
	let token = page.continuation;
	while (token && songs.length < READ) {
		const more = await api.getPlaylistMore(token, songs.length);
		if (!more.items.length || more.continuation === token) break;
		songs.push(...more.items);
		token = more.continuation;
	}
	return songs;
}

const readPlaylist = async (p: BrowseItem): Promise<Kept> => ({ ...shapeOf(await readAll(p.id)), sub: p.subtitle ?? '', at: Date.now() });

/** What each of your playlists is like, once they have been read (Playlist Tune-Up). */
export async function shapes(): Promise<{ playlist: BrowseItem; id: string; shape: Shape }[]> {
	read();
	const learning = learn();
	if (!Object.keys(kept).length) await learning;
	return own().flatMap((playlist) => (kept[playlist.id] ? [{ playlist, id: playlist.id, shape: kept[playlist.id] }] : []));
}

/** At launch, once the app has settled: read what is new, so the first question has its answer. */
export function startFits() {
	setTimeout(() => void learn(), 20_000);
}

/** Bumped as playlists are read, so what is on screen looks again. */
export const fits = $state({ turn: 0 });
let reading: Promise<void> | null = null;
let lastRead = 0;

/** Read the playlists that are new or changed since last time, one at a time, in the background. */
function learn(): Promise<void> {
	if (!reading && Date.now() - lastRead < 60_000) return Promise.resolve();
	return (reading ??= (async () => {
		lastRead = Date.now();
		read();
		const epoch = auth.epoch;
		const lists = own();
		let changed = false;
		// Not loaded yet, or signed out: nothing to learn, and nothing to forget either.
		if (!lists.length) return void (lastRead = 0);
		for (const id of Object.keys(kept)) if (!lists.some((p) => p.id === id)) delete kept[id];
		for (const p of lists) {
			const k = kept[p.id];
			if (k && k.sub === (p.subtitle ?? '') && Date.now() - k.at < WEEK) continue;
			try {
				const shape = await readPlaylist(p);
				if (epoch !== auth.epoch) return;
				kept[p.id] = shape;
				changed = true;
			} catch {
				/* this one can't be read now: the others still count */
			}
			await new Promise((r) => setTimeout(r, 120));
		}
		if (changed) {
			keep();
			index();
			answers.clear();
			fits.turn++;
		}
	})().finally(() => (reading = null)));
}

const radios = new Map<string, Promise<SongItem[]>>();
export function radio(id: string): Promise<SongItem[]> {
	let r = radios.get(id);
	if (!r) {
		r = api.radioPreview('song', id).then((l) => (Array.isArray(l) ? l : []));
		// A failed look-up is asked again next time.
		r.catch(() => radios.delete(id));
		radios.set(id, r);
		if (radios.size > 60) radios.delete(radios.keys().next().value!);
	}
	return r;
}

const answers = new Map<string, Fit[]>();

/** The playlists `song` fits best, best first, three at most. Empty when none really does. */
export async function bestFits(song: SongItem): Promise<Fit[]> {
	if (!song.video_id || api.isLocalId(song.video_id)) return [];
	const id = `${auth.epoch}:${song.video_id}`;
	const known = answers.get(id);
	if (known) return still(song, known);
	read();
	const learning = learn();
	const asked = radio(song.video_id).catch(() => null);
	// The very first time nothing is known of any playlist: worth a short wait, rather than "nothing
	// fits" that turns into tiles a second later.
	if (!Object.keys(kept).length) await Promise.race([learning, new Promise((r) => setTimeout(r, 5000))]);
	const similar = await asked;
	const lead = song.artists.split(/,|&/)[0].trim();
	const out = own()
		.flatMap((playlist) => {
			const shape = kept[playlist.id];
			const f = shape && fit(song, similar ?? [], shape);
			if (!f) return [];
			const by = f.same >= 2 && lead;
			const n = by ? f.same : f.like;
			return [{ playlist, score: f.score, why: by ? `${n} songs by ${lead}` : `${n} songs like this` }];
		})
		.sort((a, b) => b.score - a.score)
		.slice(0, 6)
		.map(({ playlist, why }) => ({ playlist, why }));
	if (similar) answers.set(id, out);
	return still(song, out);
}

/** Your playlists that already have this song, the same recording under another upload included (the
 *  album track and its official video), so it isn't added twice. */
export function holding(song: SongItem): BrowseItem[] {
	void fits.turn;
	const ids = savedIn.map[song.video_id];
	read();
	const key = songKey(song);
	return library.items.filter(
		(p) =>
			p.kind === 'playlist' &&
			p.id !== api.LIKED_MUSIC_ID &&
			p.id !== api.ON_REPEAT_ID &&
			(ids?.includes(p.id) || (!!key && !savedIn.readOnly.includes(p.id) && !!has[p.id]?.has(key)))
	);
}

/** Without the playlists that hold the song by now, and with their names as they are now. */
const still = (song: SongItem, list: Fit[]) =>
	list
		.flatMap((f) => {
			const playlist = library.items.find((p) => p.id === f.playlist.id);
			return playlist && !holding(song).includes(playlist) ? [{ ...f, playlist }] : [];
		})
		.slice(0, 3);

/** One tap: put it there. Answers whether it is in the playlist afterwards. */
export async function addToFit(f: Fit, song: SongItem): Promise<boolean> {
	if (ui.addPending) return false;
	await addSongsToPlaylist(f.playlist, [song], true);
	return !!savedIn.map[song.video_id]?.includes(f.playlist.id);
}
