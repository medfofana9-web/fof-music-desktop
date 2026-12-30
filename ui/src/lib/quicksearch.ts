// What shows while you type: songs from the song search, with the artist or album YouTube suggests,
// and its completions. The suggestions endpoint alone has two or three rows.
import * as api from './api';
import type { BrowseItem, SearchSuggestions, SongItem } from './api';
import { ranked } from './matches.js';

export type Quick = { items: BrowseItem[]; queries: SearchSuggestions['queries'] };

export const card = (s: SongItem): BrowseItem => ({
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

/** All answers together, so no row moves under your finger when the second one lands. */
export async function quickSearch(q: string, songs = 10): Promise<Quick> {
	const key = `${songs}:${q.toLowerCase()}`;
	const hit = seen.get(key);
	if (hit) return hit;
	const [sug, found, videos] = await Promise.allSettled([
		api.searchSuggestions(q), api.search(q, false), api.searchVideos(q)
	]);
	if (sug.status === 'rejected' && found.status === 'rejected' && videos.status === 'rejected') throw sug.reason;
	const s = sug.status === 'fulfilled' ? sug.value : { items: [], queries: [] };
	const rows = found.status === 'fulfilled' && Array.isArray(found.value) ? found.value : [];
	const uploads = videos.status === 'fulfilled' ? videos.value : [];
	const cards = [...rows.map(card), ...uploads.map(card), ...s.items.filter(i => i.kind === 'song')];
	const list = ranked(q, cards.map(item => ({
		video_id: item.id, title: item.title, artists: item.subtitle, duration: item.duration,
		explicit: item.explicit, item
	}))).slice(0, songs).map(hit => hit.item);
	const out: Quick = {
		items: [
			...list.slice(0, 3),
			...s.items.filter((i) => i.kind !== 'song').slice(0, 2),
			...list.slice(3)
		],
		queries: s.queries
	};
	if (sug.status === 'fulfilled' && found.status === 'fulfilled' && videos.status === 'fulfilled') {
		seen.set(key, out);
		if (seen.size > 40) seen.delete(seen.keys().next().value!);
	}
	return out;
}
