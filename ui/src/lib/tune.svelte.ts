// Playlist Tune-Up: what a playlist could do with, and doing it. Nothing changes until it is tapped,
// and everything that was done can be taken back.
import * as api from './api';
import type { BrowseItem, SongItem } from './api';
import { shapeOf } from './fit';
import { radio, readAll, shapes } from './fit.svelte';
import { isBroken } from './broken';
import { invalidateCachedPrefix } from './pagecache';
import { auth, bumpLibraryTrackCount, noteSavedIn, noteUnsavedFrom } from './player.svelte';
import { twin } from './starting.svelte';
import { likedSongs } from './suggest.svelte';
import { belongs, doubles, stranger, strays } from './tune';

export type Find = {
	key: string;
	kind: 'double' | 'dead' | 'stray' | 'belongs';
	song: SongItem;
	/** What is said under the title. */
	why: string;
	/** What the button does. */
	action: string;
	/** Dead: the upload that plays. */
	other?: SongItem;
	/** Stray: where it goes. */
	to?: BrowseItem;
};

const dead = (s: SongItem) => !!s.unavailable || isBroken(s.video_id);

const NO = 'fof:tune:no';
const COUNT = 'fof:tune:v1';
const load = <T,>(k: string, none: T): T => {
	try {
		return JSON.parse(localStorage.getItem(k) ?? 'null') ?? none;
	} catch {
		return none;
	}
};
const store = (k: string, v: unknown) => {
	try {
		localStorage.setItem(k, JSON.stringify(v));
	} catch {
		/* storage full: asked again next time */
	}
};

/** "Leave it": this one isn't brought up again. */
export function leaveIt(listId: string, f: Find) {
	store(NO, [...load<string[]>(NO, []), `${listId}|${f.key}`].slice(-1000));
}

type Count = { sub: string; n: number; at: number };
export const counts = $state<{ of: Record<string, Count> }>({ of: load(COUNT, {}) });
export function setCount(listId: string, sub: string, n: number) {
	counts.of[listId] = { sub, n, at: Date.now() };
	store(COUNT, $state.snapshot(counts.of));
}

/** Look a playlist over. `songs` is the whole of it. */
export async function lookOver(listId: string, songs: SongItem[]): Promise<Find[]> {
	const shape = shapeOf(songs);
	const [lists, hearts] = await Promise.all([shapes().catch(() => []), likedSongs()]);
	const others = lists.filter((l) => l.id !== listId);
	const out: Find[] = [];
	const spoken = new Set<string>();
	const add = (f: Find) => {
		const id = f.song.set_video_id ?? f.song.video_id;
		if (spoken.has(id)) return;
		spoken.add(id);
		out.push(f);
	};

	for (const { drop, stays } of doubles(songs, dead))
		if (drop.set_video_id)
			add({
				key: `double|${drop.video_id}|${stays.video_id}`,
				kind: 'double',
				song: drop,
				why: drop.video_id === stays.video_id ? 'Added twice' : 'Two uploads, one song',
				action: 'Keep one'
			});

	const gone = songs.filter((s) => dead(s) && s.set_video_id).slice(0, 12);
	const twins = await Promise.all(gone.map((s) => twin(s).catch(() => null)));
	gone.forEach((song, i) => {
		const other = twins[i] && !dead(twins[i]!) ? twins[i]! : undefined;
		add({ key: `dead|${song.video_id}`, kind: 'dead', song, other, why: other ? 'Found one that plays' : 'No other version found', action: other ? 'Swap' : 'Remove' });
	});

	// The radio of the few likeliest has the last word, asked together.
	const away = strays(songs, shape, others).filter((x) => x.song.set_video_id && !spoken.has(x.song.set_video_id)).slice(0, 8);
	const radios = await Promise.all(away.map((x) => radio(x.song.video_id).catch(() => [])));
	away
		.filter((x, i) => stranger(x.song, radios[i], shape))
		.slice(0, 5)
		.forEach(({ song, to }) => {
			const there = others.find((o) => o.id === to)!.playlist;
			add({ key: `stray|${song.video_id}|${to}`, kind: 'stray', song, to: there, why: `Fits ${there.title}`, action: 'Move' });
		});

	for (const song of belongs(hearts, shape, others, 5))
		add({ key: `belongs|${song.video_id}`, kind: 'belongs', song: { ...song, set_video_id: undefined }, why: song.artists, action: 'Add' });

	const no = new Set(load<string[]>(NO, []));
	return out.filter((f) => !no.has(`${listId}|${f.key}`));
}

// --- doing it, and taking it back ---------------------------------------------------------------

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function put(listId: string, song: SongItem, twice = false) {
	const row = { ...song, set_video_id: undefined, unavailable: undefined };
	const went = api.isLocalPlaylist(listId) ? (await api.addToLocalPlaylist(listId, [row]))[0] : await api.addToPlaylist(listId, song.video_id, twice);
	noteSavedIn(listId, [song.video_id]);
	if (went) {
		bumpLibraryTrackCount(listId, 1);
		if (!api.isLocalPlaylist(listId)) api.libraryHooks.added?.(listId, row);
	}
	return went;
}
async function drop(listId: string, song: SongItem, still = false) {
	const row = now(song.set_video_id!);
	await api.removeFromPlaylist(listId, song.video_id, row);
	gone.add(row);
	bumpLibraryTrackCount(listId, -1);
	if (!still) noteUnsavedFrom(listId, song.video_id);
}
/** The row a song just got, once YouTube shows it: the last one holding it. */
async function rowOf(listId: string, videoId: string): Promise<SongItem | null> {
	for (const ms of [0, 1200, 3000]) {
		if (ms) await wait(ms);
		const row = (await readAll(listId).catch(() => [] as SongItem[])).findLast((s) => s.video_id === videoId && s.set_video_id);
		if (row) return row;
	}
	return null;
}

export type Undo = () => Promise<void>;

/** A song put back gets a new row id from YouTube: old one → new one. */
const moved = new Map<string, string>();
const now = (row: string): string => (moved.has(row) ? now(moved.get(row)!) : row);
/** Rows taken out and not put back: nothing can be placed in front of those. */
const gone = new Set<string>();

/** Do one, and answer how to take it back. `songs` is the playlist as it was read. */
export async function apply(listId: string, songs: SongItem[], f: Find): Promise<Undo> {
	const epoch = auth.epoch;
	const guard = () => {
		if (epoch !== auth.epoch) throw 'The account changed. Open the playlist again.';
	};
	const at = songs.findIndex((s) => s.set_video_id && f.song.set_video_id && now(s.set_video_id) === now(f.song.set_video_id));
	const next = songs.slice(at + 1).find((s) => s.set_video_id && !gone.has(now(s.set_video_id)))?.set_video_id;
	const after = () => (next ? now(next) : null);
	const settle = (...ids: string[]) => ids.forEach((id) => invalidateCachedPrefix(`playlist:${id}`));
	/** Back in, and back where it was where the playlist keeps an order of its own. */
	const back = async () => {
		await put(listId, f.song, true);
		const row = await rowOf(listId, f.song.video_id);
		if (!row) return;
		moved.set(now(f.song.set_video_id!), row.set_video_id!);
		const before = after();
		if (before) await api.moveInPlaylist(listId, row.set_video_id!, before).catch(() => {});
	};
	const out = async (id: string, videoId: string) => {
		const row = await rowOf(id, videoId);
		if (!row) throw 'YouTube has not caught up yet. Try again in a moment.';
		await drop(id, row);
	};
	let undo: Undo;
	if (f.kind === 'belongs') {
		const went = await put(listId, f.song);
		undo = async () => void (went && (await out(listId, f.song.video_id)));
	} else if (f.kind === 'stray' && f.to) {
		const to = f.to.id;
		// There first, so a refusal loses nothing.
		const went = await put(to, f.song);
		await drop(listId, f.song);
		settle(to);
		undo = async () => {
			await back();
			if (went) await out(to, f.song.video_id);
			settle(to);
		};
	} else if (f.other) {
		const other = f.other;
		const went = await put(listId, other);
		await drop(listId, f.song);
		const before = after();
		if (went && before)
			void rowOf(listId, other.video_id).then(async (row) => {
				if (row) await api.moveInPlaylist(listId, row.set_video_id!, before).catch(() => {});
				settle(listId);
			});
		undo = async () => {
			await back();
			if (went) await out(listId, other.video_id);
		};
	} else {
		const twice = songs.some((s) => s !== f.song && s.video_id === f.song.video_id);
		await drop(listId, f.song, twice);
		undo = back;
	}
	settle(listId);
	return async () => {
		guard();
		await undo();
		settle(listId);
	};
}
