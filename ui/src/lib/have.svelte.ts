// Which songs you already have, said on every list that isn't yours: in your playlists (another
// upload of the same recording counts, fit.svelte.ts) or in your library's Songs, hearted or saved.
import type { SongItem } from './api';
import * as api from './api';
import { holding, readAll } from './fit.svelte';
import { auth, isLiked, songIsMine } from './player.svelte';
import { songKey } from './samesong';
import { likedSongs } from './suggest.svelte';

/** Those songs by recording, so the album track of a video you hearted counts too. */
let hearts = $state.raw<Map<string, SongItem[]>>(new Map());
let readFor = -1;
let readAt = 0;

/** Read them the first time a list asks, and again now and then. Not while the app is still
 *  starting: Home asks at once, and its songs come first. */
function look() {
	if (readFor === auth.epoch && Date.now() - readAt < 10 * 60_000) return;
	const epoch = auth.epoch;
	const switched = readFor !== epoch;
	readFor = epoch;
	readAt = Date.now();
	setTimeout(
		async () => {
			if (epoch !== auth.epoch) return;
			const songs = await likedSongs();
			// Couldn't be read: what was known still stands, unless it was another account's.
			if (epoch !== auth.epoch || (!songs.length && !switched)) return;
			const next = new Map<string, SongItem[]>();
			for (const s of songs) {
				const key = songKey(s);
				if (key) next.set(key, [...(next.get(key) ?? []), { ...s, rating: 'like' }]);
			}
			hearts = next;
			// Saved on YouTube without a heart: in Songs all the same.
			const ids = new Set(songs.map((s) => s.video_id));
			const saved = await readAll(api.LIBRARY_SONGS_ID).catch(() => [] as SongItem[]);
			if (epoch !== auth.epoch || !saved.length) return;
			for (const s of saved) {
				const key = songKey(s);
				if (key && !ids.has(s.video_id)) next.set(key, [...(next.get(key) ?? []), { ...s, library: { ...s.library, in_library: true } }]);
			}
			hearts = new Map(next);
		},
		Math.max(0, 8000 - performance.now())
	);
}

// Through `songIsMine`, so taking a heart off drops it here at once.
const hearted = (song: SongItem) => songIsMine(song) || !!hearts.get(songKey(song))?.some(songIsMine);

const homes = (song: SongItem, but?: string) => holding(song).filter((p) => p.id !== but);

/** "In African Gold", "In Gold and 2 more", "In your library", or nothing. `heartShown`: a red heart
 *  on the row has said it already. `but`: the playlist being looked at. */
export function haveLabel(song: SongItem, heartShown: boolean, but?: string): string {
	look();
	const [first, ...rest] = homes(song, but);
	if (first) return `In ${first.title}${rest.length ? ` and ${rest.length} more` : ''}`;
	return hearted(song) && !(heartShown && isLiked(song)) ? 'In your library' : '';
}

export function haveIt(song: SongItem): boolean {
	look();
	return hearted(song) || homes(song).length > 0;
}
