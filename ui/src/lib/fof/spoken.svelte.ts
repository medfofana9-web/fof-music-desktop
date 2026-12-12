// Playing spoken word and remembering where you were. Every Quran, lecture, podcast and audiobook
// item goes through `playSpoken`, which tags the queue `FOFSPOKEN:<kind>` (the native autoplay then
// never appends music) and resumes the saved place. A tracker writes the place every few seconds
// while one plays: podcast and lecture positions, audiobook chapters, the last Quran surah/verse.
import * as api from '$lib/api';
import type { SongItem } from '$lib/api';
import { playback, toast } from '$lib/player.svelte';
import { SPOKEN_SOURCE, isSpokenId, resumeAt, spokenSong, type Spoken, type SpokenKind } from './media';
import { localList, save } from './kv';

export type Spot = {
	id: string;
	t: number;
	d: number;
	at: number;
	title: string;
	artist: string;
	art?: string;
	kind: SpokenKind;
	ref?: string;
	url?: string;
	album?: string;
};

const SPOTS = 'fof.spots.v1';
const MAX = 300;

/** Every saved place, newest first. */
export const spots = $state({ list: localList<Spot>(SPOTS) });
/** What the queue rows we started stand for (their ids are opaque). */
const known = new Map<string, Spoken & { id: string }>();

/** What a queue row we started stands for. */
export const metaOf = (id: string | undefined) => (id ? known.get(id) : undefined);
export const spotOf = (id: string) => spots.list.find((s) => s.id === id);
export function forget(id: string) {
	spots.list = spots.list.filter((s) => s.id !== id);
	save(SPOTS, spots.list);
}

function write(s: Spot) {
	const rest = spots.list.filter((x) => x.id !== s.id);
	spots.list = [s, ...rest].slice(0, MAX);
	save(SPOTS, spots.list);
}

/** Things to pick up again: started, not finished, newest first. */
export function continuing(kinds?: SpokenKind[]): Spot[] {
	return spots.list.filter((s) => (!kinds || kinds.includes(s.kind)) && s.t >= 15 && (!s.d || s.t < s.d - 30));
}

/** Seek to `secs` once `id` is the track playing with a known length (the player loads first). */
async function seekWhenPlaying(id: string, secs: number) {
	for (let i = 0; i < 60; i++) {
		await new Promise((r) => setTimeout(r, 150));
		if (playback.now?.videoId !== id) continue;
		if (playback.duration > 0) {
			await api.seek(Math.min(secs, Math.max(0, playback.duration - 5)));
			return;
		}
	}
}

/** Play a list of spoken items from `start`, resuming the saved place of the one at `start`
 *  (or `at` seconds when given). */
export async function playSpoken(list: Spoken[], start: number, source: SpokenKind | string, name: string, at?: number) {
	const rows: SongItem[] = [];
	let first = 0;
	list.forEach((s, i) => {
		const row = spokenSong(s);
		if (!row) return;
		if (i === start) first = rows.length;
		known.set(row.video_id, { ...s, id: row.video_id });
		rows.push(row);
	});
	if (!rows.length) return toast.error('This can’t be played here.');
	try {
		await api.playPlaylist(rows, first, SPOKEN_SOURCE + source, name, false, undefined, false);
	} catch {
		return toast.error('Playback could not start.');
	}
	const id = rows[first].video_id;
	const t = at ?? resumeAt(spotOf(id));
	if (t > 0) void seekWhenPlaying(id, t);
}

/** YouTube-hosted spoken word (Imam Feysal's recitations): plays through the YouTube engine, still
 *  tagged as spoken so autoplay leaves it alone. */
export async function playSpokenVideos(rows: SongItem[], start: number, source: string, name: string) {
	try {
		await api.playPlaylist(rows, start, SPOKEN_SOURCE + source, name, false, undefined, false);
	} catch {
		toast.error('Playback could not start.');
	}
}

/** Rows that already have their own ids (an audiobook's FOF: chapters): same tagging and resume. */
export async function playRows(rows: SongItem[], metas: Spoken[], start: number, source: SpokenKind, name: string) {
	rows.forEach((r, i) => metas[i] && known.set(r.video_id, { ...metas[i], id: r.video_id }));
	try {
		await api.playPlaylist(rows, start, SPOKEN_SOURCE + source, name, false, undefined, false);
	} catch {
		return toast.error('Playback could not start.');
	}
	const id = rows[start]?.video_id;
	const t = id ? resumeAt(spotOf(id)) : 0;
	if (id && t > 0) void seekWhenPlaying(id, t);
}

/** Register rows started elsewhere (an audiobook's FOF: chapters) so their place is kept too. */
export function track(id: string, s: Spoken) {
	known.set(id, { ...s, id });
}

export function setSpeed(speed: number) {
	void api.setPlaybackParams(speed, playback.semitones, playback.reverb).catch(() => toast.error('Could not change the speed.'));
}

let last = 0;
let lastId = '';
/** Start once (root layout, phone only): saves the place of whatever spoken item is playing. */
export function startTracker() {
	return $effect.root(() => {
		$effect(() => {
			const id = playback.now?.videoId ?? '';
			const pos = playback.position;
			const dur = playback.duration;
			const meta = known.get(id);
			if (!id || (!meta && !isSpokenId(id) && !spotOf(id))) return;
			const now = Date.now();
			if (id === lastId && now - last < 5000) return;
			if (pos < 1) return;
			last = now;
			lastId = id;
			const prev = spotOf(id);
			const m = meta ?? prev;
			if (!m) return;
			write({
				id,
				t: pos,
				d: dur || prev?.d || 0,
				at: now,
				title: m.title,
				artist: m.artist,
				art: m.art,
				kind: m.kind,
				ref: m.ref,
				url: 'url' in m ? m.url : undefined,
				album: m.album
			});
		});
	});
}

/** The newest saved place whose ref starts with `prefix` (`quran:`, `mc:<series>`, `pod:<show>`). */
export const latest = (prefix: string) => spots.list.find((s) => s.ref?.startsWith(prefix));
