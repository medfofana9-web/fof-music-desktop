// One row per song in Library ▸ Songs: the same song hearted twice (the album track and its music
// video, an "Official Audio" upload) shows once. Two different songs must never share a key: the
// first version of this kept only a-z and 0-9, so every Arabic title by one reciter came out as the
// same empty string and all but one of them vanished from the library.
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

const seconds = (d?: string | null) => (d ?? '').split(':').reduce((n, p) => n * 60 + (Number(p) || 0), 0);

/** Two uploads of one recording rather than two takes: lengths within 20 s, or not known. */
export const sameLength = (a: Row, b: Row) => {
	const [x, y] = [seconds(a.duration), seconds(b.duration)];
	return !x || !y || Math.abs(x - y) <= 20;
};

/** The first copy of each song. A copy more than 20 s longer or shorter is another recording (a live
 *  cut, an extended mix, another reading of the same surah) and stays. */
export function uniqueSongs<T extends Row>(list: readonly T[]): T[] {
	const ids = new Set<string>();
	const byKey = new Map<string, number[]>();
	return list.filter((s) => {
		if (ids.has(s.video_id)) return false;
		ids.add(s.video_id);
		const key = songKey(s);
		if (!key) return true;
		const len = seconds(s.duration);
		const kept = byKey.get(key);
		if (!kept) return byKey.set(key, [len]), true;
		if (kept.some((k) => !k || !len || Math.abs(k - len) <= 20)) return false;
		kept.push(len);
		return true;
	});
}
