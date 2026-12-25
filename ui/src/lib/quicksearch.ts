// What shows while you type: songs from the song search, with the artist or album YouTube suggests,
// and its completions. The suggestions endpoint alone has two or three rows.
import * as api from './api';
import type { BrowseItem, SearchSuggestions, SongItem } from './api';
import { uniqueSongs } from './samesong';

export type Quick = { items: BrowseItem[]; queries: SearchSuggestions['queries'] };

const card = (s: SongItem): BrowseItem => ({
	kind: 'song',
	id: s.video_id,
	title: s.title,
	subtitle: s.artists,
	thumbnail: s.thumbnail,
	artistRuns: s.artist_runs,
	duration: s.duration,
	albumId: s.album_id,
	explicit: s.explicit,
	isUpload: s.is_upload
});

const seen = new Map<string, Quick>();

/** Both answers together, so no row moves under your finger when the second one lands. */
export async function quickSearch(q: string, songs = 10): Promise<Quick> {
	const key = `${songs}:${q.toLowerCase()}`;
	const hit = seen.get(key);
	if (hit) return hit;
	const [sug, found] = await Promise.allSettled([api.searchSuggestions(q), api.search(q, false)]);
	if (sug.status === 'rejected' && found.status === 'rejected') throw sug.reason;
	const s = sug.status === 'fulfilled' ? sug.value : { items: [], queries: [] };
	const rows = found.status === 'fulfilled' && Array.isArray(found.value) ? found.value : [];
	const list = uniqueSongs(rows).slice(0, songs).map(card);
	const out: Quick = {
		// Songs, then who and what they are from. A song only the suggestions know goes on top: it is
		// YouTube's own first guess at what you mean.
		items: [
			...s.items.filter((i) => i.kind === 'song' && !list.some((l) => l.id === i.id || l.title === i.title)).slice(0, 1),
			...list.slice(0, 3),
			...s.items.filter((i) => i.kind !== 'song').slice(0, 2),
			...list.slice(3)
		],
		queries: s.queries
	};
	if (sug.status === 'fulfilled' && found.status === 'fulfilled') {
		seen.set(key, out);
		if (seen.size > 40) seen.delete(seen.keys().next().value!);
	}
	return out;
}
