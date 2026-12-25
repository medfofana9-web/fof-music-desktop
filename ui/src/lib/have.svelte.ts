// Which songs you already have, said on every list that isn't yours: in your playlists (another
// upload of the same recording counts, fit.svelte.ts) or in Liked Music.
import type { SongItem } from './api';
import { holding } from './fit.svelte';
import { isLiked } from './player.svelte';
import { songKey } from './samesong';
import { likedSongs } from './suggest.svelte';

/** Recordings you have hearted, whichever upload it was. */
let hearts = $state.raw<Set<string>>(new Set());

/** Read Liked Music (kept for ten minutes) before a page that says what you have. */
export function lookForHave() {
	void likedSongs().then((l) => (hearts = new Set(l.map((s) => songKey(s)).filter(Boolean))));
}

const hearted = (song: SongItem) => {
	const key = songKey(song);
	return isLiked(song) || (!!key && hearts.has(key));
};

/** "In African Gold", "In Gold and 2 more", "In Liked Music", or nothing. A heart on the row has
 *  said Liked Music already. */
export function haveLabel(song: SongItem, heartShown: boolean): string {
	const homes = holding(song);
	if (homes.length) return `In ${homes[0].title}${homes.length > 1 ? ` and ${homes.length - 1} more` : ''}`;
	return hearted(song) && !(heartShown && isLiked(song)) ? 'In Liked Music' : '';
}

export const haveIt = (song: SongItem) => hearted(song) || holding(song).length > 0;
