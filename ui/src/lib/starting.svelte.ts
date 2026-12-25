// A song you tapped, from the tap until it sounds. The core only says "now playing" once it has the
// stream, seconds later on a bad day, and on a refusal it said so once and stopped: the tap looked
// dead. Here the tap shows at once, a refusal is asked again, and the same song under another upload
// stands in when YouTube won't serve the one that was tapped.
import * as api from './api';
import type { SongItem } from './api';
import { songKey } from './samesong';
import { noteBroken, notePlayed } from './broken';

export const starting = $state<{ song: SongItem | null }>({ song: null });

/** Waits before the second and third try. */
const AGAIN = [900, 2500];
/** No sound and no answer for this long is a failed try as well. */
const SILENT = 15_000;

let run = 0;
let tries = 0;
/** What was playing at the tap: its own late news is not the new song starting. */
let before = '';
let stoodIn = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let failed: (song: SongItem, message: string) => void = () => {};

export function begin(song: SongItem, playing: string | undefined, onfail: typeof failed): Promise<void> {
	// Tapped again because nothing seemed to happen: it is on its way, and starting over would only
	// make it later.
	if (starting.song?.video_id === song.video_id) return Promise.resolve();
	run++;
	tries = 0;
	stoodIn = false;
	before = playing ?? '';
	failed = onfail;
	starting.song = song;
	return attempt(song, run);
}

/** Only the look of it, for a playlist's row: the core walks past what won't play there. */
export function show(song: SongItem | undefined, playing: string | undefined) {
	stop();
	if (!song) return;
	before = playing ?? '';
	starting.song = song;
	timer = setTimeout(stop, SILENT);
}

export function stop() {
	run++;
	clearTimeout(timer);
	starting.song = null;
}

function attempt(song: SongItem, r: number): Promise<void> {
	clearTimeout(timer);
	timer = setTimeout(() => again(r, ''), SILENT);
	return api.play(song).catch((e) => again(r, String(e)));
}

/** Something started. The tapped song, or anything but what played before it: this is over. */
export function heard(videoId: string) {
	notePlayed(videoId);
	const s = starting.song;
	if (s && (videoId === s.video_id || videoId !== before)) stop();
}

/** An error from the core. True when it is being dealt with here and nobody has to be told yet. */
export function refused(message: string, videoId?: string): boolean {
	const s = starting.song;
	if (!s || (videoId && videoId !== s.video_id)) return false;
	// Nothing another try would change.
	if (/no longer on your disk|Personal library/i.test(message)) {
		stop();
		return false;
	}
	again(run, message);
	return true;
}

function again(r: number, message: string) {
	const song = starting.song;
	if (r !== run || !song) return;
	clearTimeout(timer);
	const wait = AGAIN[tries++];
	if (wait !== undefined) {
		timer = setTimeout(() => r === run && void attempt(song, r), wait);
		return;
	}
	const offline = !navigator.onLine || /reach YouTube|network|connection/i.test(message);
	if (!stoodIn && !offline && !api.isLocalId(song.video_id)) {
		stoodIn = true;
		void twin(song).then((other) => {
			if (r !== run) return;
			if (other) {
				noteBroken(song.video_id);
				starting.song = other;
				void attempt(other, r);
			} else {
				noteBroken(song.video_id); // Playlist Tune-Up offers to swap it
				give(song, message);
			}
		});
		return;
	}
	give(song, message);
}

function give(song: SongItem, message: string) {
	stop();
	failed(song, message);
}

/** The same song under another upload, from YouTube Music's own search. */
export async function twin(song: SongItem): Promise<SongItem | null> {
	const key = songKey(song);
	if (!key) return null;
	const found = await api.search(`${song.title} ${song.artists}`, false).catch(() => [] as SongItem[]);
	return found.find((s) => s.video_id !== song.video_id && songKey(s) === key) ?? null;
}
