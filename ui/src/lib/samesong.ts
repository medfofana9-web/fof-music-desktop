// The title/artist key is for grouping or display only: it is not recording identity.
import { mergeSongRows } from './library-recovery.ts';
type Row = { video_id: string; title: string; artists: string; duration?: string | null };

/** The words YouTube adds to another upload of the same recording. */
const UPLOAD = /\s*[([](official|music video|audio|lyric|lyrics|visualizer|remaster(ed)?)[^)\]]*[)\]]/giu;
const plain = (s: string) =>
	s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();

/** "" when there is nothing left to compare by: such a song is only ever itself. */
export function songKey(s: Row): string {
	const title = plain(s.title.replace(UPLOAD, ''));
	const artist = plain(s.artists.split(/[,&]| feat/i)[0]);
	return title && artist ? `${title}|${artist}` : '';
}

// Exact provider identity is the only safe deduplication rule for a recovery library.
export function uniqueSongs<T extends Row>(list: readonly T[]): T[] {
	return mergeSongRows([...list]);
}
