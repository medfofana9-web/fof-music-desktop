// Match artists against the device catalogue, not against search results or radio.
// The offline index stores the artist byline, so exact name matching is the fallback
// when there is no channel ID. Never use substring matches (e.g. "Joe" / "Joey").
import type { ArtistRun, SongItem } from './api';

export type DeviceArtist = { name: string; id?: string };

const normalized = (name: string) => name.normalize('NFKD').replace(/\p{M}/gu, '')
	.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();

function credits(text: string): string[] {
	return text.split(/\s*(?:,|;|\s+(?:feat\.?|ft\.?|featuring|with|&|×|and)\s+)\s*/i)
		.map(normalized).filter(Boolean);
}

export function currentDeviceArtist(artists: string, runs?: ArtistRun[], id?: string): DeviceArtist {
	const linked = runs?.find((r) => r.id && r.text.trim());
	const name = linked?.text ?? artists.trim().split(/\s*(?:,|;|\s+(?:feat\.?|ft\.?|featuring)\s+)\s*/i)[0];
	return { name: name.trim(), id: linked?.id ?? id };
}

export function matchesDeviceArtist(song: SongItem, artist: DeviceArtist): boolean {
	const name = normalized(artist.name);
	if (!name) return false;
	const runs = song.artist_runs?.filter((r) => r.text.trim() && !/^[\s,&;]+$/.test(r.text)) ?? [];
	if (artist.id && (song.artist_id === artist.id || runs.some((r) => r.id === artist.id))) return true;
	// A linked artist with the same name but a different ID is not the target.
	const matchingRuns = runs.filter((r) => normalized(r.text) === name);
	if (matchingRuns.length) return matchingRuns.some((r) => !artist.id || !r.id || r.id === artist.id);
	if (artist.id && song.artist_id && normalized(song.artists) === name) return false;
	return normalized(song.artists) === name || credits(song.artists).includes(name);
}

/** Device lists are authoritative. Preserve distinct recordings (live, remix, clean, etc.).
 * A download present in more than one playlist still appears only once by its actual ID. */
export function deviceArtistSongs(artist: DeviceArtist, ...sources: SongItem[][]): SongItem[] {
	const seen = new Set<string>();
	const out: SongItem[] = [];
	for (const source of sources) for (const song of source) {
		if (!song.video_id || song.video_id.startsWith('FOFURL:') || seen.has(song.video_id) || song.unavailable) continue;
		if (!matchesDeviceArtist(song, artist)) continue;
		seen.add(song.video_id);
		out.push(song);
	}
	return out.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true }));
}
