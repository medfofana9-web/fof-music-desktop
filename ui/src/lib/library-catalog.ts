// The library is a union of collections, not just the provider's saved-songs browse.
// No writes or playback requests happen here. All sources are metadata the user already saved.
import type { BrowseItem, SongItem } from './api';

type Page = { items: SongItem[]; continuation?: string };
export type CatalogReader = {
	list: () => Promise<BrowseItem[]>;
	localLists: () => Promise<BrowseItem[]>;
	open: (id: string) => Promise<Page>;
	more: (token: string) => Promise<Page>;
};
export type CatalogSnapshot = { rows: SongItem[]; failed: string[] };

const SPECIAL = new Set(['LM', 'SE', 'FEmusic_liked_videos', 'FEmusic_library_privately_owned_tracks', 'LIMUSIC_ON_REPEAT']);
const keyOf = (id: string) => id.replace(/^VL/, '');
export const playlistSources = (items: BrowseItem[]) => {
	const seen = new Set<string>();
	return items.filter(item => {
		const key = keyOf(item.id);
		if (item.kind !== 'playlist' || !key || SPECIAL.has(key) || key.startsWith('RD') || seen.has(key)) return false;
		seen.add(key);
		return true;
	});
};

/** Walk every continuation, including empty/duplicate pages. A failed list does not hide the
 * other lists, nor does it turn partial results into an authoritative "no matches". */
export async function readLibraryCatalog(
	reader: CatalogReader, signedIn: boolean, emit: (snapshot: CatalogSnapshot) => void,
	valid: () => boolean = () => true, knownLists: BrowseItem[] = []
): Promise<CatalogSnapshot> {
	const rows = new Map<string, SongItem>();
	const failed: string[] = [];
	const snapshot = () => ({ rows: [...rows.values()], failed: [...failed] });
	const publish = () => { if (valid()) emit(snapshot()); };
	const read = async (id: string) => {
		try {
			let page = await reader.open(id);
			const visited = new Set<string>();
			while (valid()) {
				for (const row of page.items) {
					if (!row.video_id) continue;
					const prior = rows.get(row.video_id);
					// Keep the preferred saved/liked row, but don't throw away richer metadata
					// supplied by another source (e.g. artist links or the saved-song menu).
					if (!prior) rows.set(row.video_id, row);
					else rows.set(row.video_id, { ...row, ...prior, library: prior.library?.in_library ? prior.library : row.library ?? prior.library,
						artist_id: prior.artist_id || row.artist_id, artist_runs: prior.artist_runs?.length ? prior.artist_runs : row.artist_runs,
						album: prior.album || row.album, duration: prior.duration || row.duration,
						thumbnail: prior.thumbnail || row.thumbnail, unavailable: prior.unavailable && row.unavailable });
				}
				publish();
				const token = page.continuation;
				if (!token) return;
				if (visited.has(token)) throw Error('Repeated continuation');
				visited.add(token);
				page = await reader.more(token);
			}
		} catch { if (valid()) { failed.push(id); publish(); } }
	};
	// Load the explicit sources first so the usual recently-added order is retained.
	if (signedIn) {
		await read('VLLM');
		if (!valid()) return snapshot();
		await read('FEmusic_liked_videos');
	}
	if (!valid()) return snapshot();
	let lists: BrowseItem[] = [];
	try { lists = signedIn ? await reader.list() : await reader.localLists(); }
	catch {
		failed.push('playlists');
		if (signedIn) try { lists = await reader.localLists(); } catch { failed.push('local playlists'); }
		publish();
	}
	for (const list of playlistSources([...lists, ...knownLists])) {
		if (!valid()) break;
		await read(list.id);
	}
	return snapshot();
}

// Search title, artist and album, across case/accents/punctuation and optional word separators.
const normalized = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export function filterLibraryTracks<T extends SongItem>(items: T[], query: string): T[] {
	const q = normalized(query);
	if (!q) return items;
	const compact = q.replace(/ /g, '');
	return items.filter(s => {
		const fields = [s.title, s.artists, s.album ?? ''].map(normalized);
		const all = fields.join(' ');
		return q.split(' ').every(word => all.includes(word) || fields.some(field => field.replace(/ /g, '').includes(word))) || fields.some(field => field.replace(/ /g, '').includes(compact));
	});
}
