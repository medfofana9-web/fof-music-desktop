// The Quran screens' shared state: the surah list, the reciter you chose, saved verses, what is
// playing, and running on into the next surah for verse-by-verse reciters.
import * as api from '$lib/api';
import { playback } from '$lib/player.svelte';
import { localList, save } from './kv';
import { spokenSong } from './media';
import { FALLBACK_RECITER, parseRef, queueFor, reciters, surahs, type Reciter, type Surah } from './quran';
import { latest, metaOf, track } from './spoken.svelte';

const RECITER = 'fof.quran.reciter';
const SAVED = 'fof.quran.saved';
export type SavedVerse = { s: number; v: number; at: number };

export const Q = $state({
	list: null as Surah[] | null,
	recs: null as Reciter[] | null,
	reciter: (typeof localStorage !== 'undefined' && localStorage.getItem(RECITER)) || FALLBACK_RECITER.id,
	saved: localList<SavedVerse>(SAVED),
	error: ''
});

export async function loadQuran() {
	try {
		if (!Q.list) Q.list = await surahs();
	} catch {
		Q.error = 'The surah list could not load. Check your connection.';
	}
	if (!Q.recs) Q.recs = await reciters().catch(() => null);
}

export const recById = (id: string) => Q.recs?.find((r) => r.id === id);
export const currentReciter = () => recById(Q.reciter) ?? (Q.reciter === FALLBACK_RECITER.id ? FALLBACK_RECITER : (Q.recs?.[2] ?? FALLBACK_RECITER));
export function chooseReciter(id: string) {
	Q.reciter = id;
	try {
		localStorage.setItem(RECITER, id);
	} catch {
		/* this session only */
	}
}

export const isSaved = (s: number, v: number) => Q.saved.some((x) => x.s === s && x.v === v);
export function toggleSaved(s: number, v: number) {
	Q.saved = isSaved(s, v) ? Q.saved.filter((x) => !(x.s === s && x.v === v)) : [{ s, v, at: Date.now() }, ...Q.saved];
	save(SAVED, Q.saved);
}

/** The surah and verse playing now, when it is a Quran item. */
export const nowQuran = () => parseRef(metaOf(playback.now?.videoId)?.ref);
/** Where you left off. */
export const lastQuran = () => {
	const s = latest('quran:');
	const r = parseRef(s?.ref);
	return s && r ? { ...r, t: s.t, d: s.d, at: s.at } : null;
};

export async function playSurah(r: Reciter, n: number, from = 1, at?: number) {
	const { playSpoken } = await import('./spoken.svelte');
	if (!Q.list) await loadQuran();
	if (!Q.list) return;
	const { items, start } = await queueFor(r, Q.list, n, from);
	await playSpoken(items, start, 'quran', `Quran · ${r.name}`, at);
}

let extended = '';
/** Verse-by-verse queues hold one surah: when its last verse starts, the next surah follows. */
export function startQuranFollow() {
	return $effect.root(() => {
		$effect(() => {
			const id = playback.now?.videoId;
			const q = playback.queue;
			const ref = nowQuran();
			if (!id || !ref || !ref.verse || q.currentIndex < q.items.length - 1) return;
			const key = `${ref.reciter}:${ref.surah}`;
			if (extended === key || ref.surah >= 114) return;
			extended = key;
			const r = recById(ref.reciter) ?? (ref.reciter === FALLBACK_RECITER.id ? FALLBACK_RECITER : null);
			if (!r || r.kind !== 'verse' || !Q.list) return;
			void queueFor(r, Q.list, ref.surah + 1).then(({ items }) => {
				const rows = items.flatMap((s) => {
					const row = spokenSong(s);
					if (row) track(row.video_id, s);
					return row ?? [];
				});
				if (rows.length) void api.addToQueue(rows, `Quran · ${r.name}`);
			});
		});
	});
}
