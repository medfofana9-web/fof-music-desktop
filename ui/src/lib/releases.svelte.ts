// New From Your Artists: what the artists you play have put out. YouTube only says the year, so a
// release counts as new from the day this app first sees it; the first look sets the baseline.
import * as api from './api';
import type { AlbumPage, BrowseItem, SongItem } from './api';
import { bestFits, type Fit } from './fit.svelte';
import { auth, library } from './player.svelte';
import { profile } from './taste.svelte';
import { mergeReleases, releasesOf, type Release } from './releases';

const KEY = 'fof:releases:v1';
const EVERY = 6 * 3600_000;
const ARTISTS = 30;

type Kept = { at: number; for: string; seen: Record<string, string[]>; list: Release[] };
const blank = (): Kept => ({ at: 0, for: '', seen: {}, list: [] });
function load(): Kept {
	try {
		return { ...blank(), ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
	} catch {
		return blank();
	}
}
let kept = load();
export const releases = $state<{ list: Release[]; looking: boolean; at: number }>({ list: kept.list, looking: false, at: kept.at });

/** The artists to ask about: the ones you play most, then the ones you follow. */
async function who(): Promise<{ id: string; name: string }[]> {
	const p = await profile().catch(() => null);
	const out = new Map<string, string>();
	for (const a of p?.artists ?? []) if (a.id?.startsWith('UC')) out.set(a.id, a.name);
	for (const s of [...library.subscriptions]) if (s.kind === 'artist' && s.id.startsWith('UC') && !out.has(s.id)) out.set(s.id, s.title);
	return [...out].slice(0, ARTISTS).map(([id, name]) => ({ id, name }));
}

let running: Promise<void> | null = null;
export function lookForReleases(force = false): Promise<void> {
	const me = auth.account?.name ?? '';
	if (kept.for !== me) kept = { ...blank(), for: me };
	if (!force && Date.now() - kept.at < EVERY) return Promise.resolve();
	return (running ??= (async () => {
		releases.looking = true;
		try {
			const artists = await who();
			const year = new Date().getFullYear();
			let list = kept.list;
			let answered = 0;
			// Three at a time: quick enough, and never in the way of a song starting.
			for (let i = 0; i < artists.length; i += 3) {
				await Promise.all(
					artists.slice(i, i + 3).map(async (a) => {
						const page = await api.getArtist(a.id).catch(() => null);
						if (!page) return;
						answered++;
						const got = releasesOf(page.sections, a, year);
						list = mergeReleases(list, got, kept.seen[a.id], Date.now(), year);
						kept.seen[a.id] = [...new Set([...(kept.seen[a.id] ?? []), ...got.map((r) => r.item.id)])];
					})
				);
			}
			if (!answered) return;
			kept = { at: Date.now(), for: me, seen: kept.seen, list };
			releases.list = list;
			releases.at = kept.at;
			try {
				localStorage.setItem(KEY, JSON.stringify(kept));
			} catch {
				/* storage full: looked up again next launch */
			}
		} finally {
			releases.looking = false;
			running = null;
		}
	})());
}

export type Detail = { page: AlbumPage; songs: SongItem[]; fit: Fit | null };
const details = new Map<string, Promise<Detail>>();
/** Its songs, and the playlist they go best in. */
export function detail(item: BrowseItem): Promise<Detail> {
	const key = `${auth.epoch}:${item.id}`;
	let d = details.get(key);
	if (!d) {
		d = (async () => {
			const page = await api.getAlbum(item.id);
			const songs = page.items.map((s) => ({ ...s, thumbnail: s.thumbnail ?? page.thumbnail ?? item.thumbnail }));
			const fit = songs[0] ? ((await bestFits(songs[0]).catch(() => []))[0] ?? null) : null;
			return { page, songs, fit };
		})();
		d.catch(() => details.delete(key));
		details.set(key, d);
	}
	return d;
}
