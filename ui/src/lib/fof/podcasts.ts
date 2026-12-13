// Podcasts from the Apple Podcasts directory, ported from the FOF web app (lib/podcasts.js): search
// as you type, show pages, episodes, the same JSONP calls to itunes.apple.com (it sends no CORS
// headers), and a show's own RSS feed when the directory lists no episodes. Feeds are read
// natively (`fof_fetch_feed`), as the previous iPhone app did.
import { invoke } from '@tauri-apps/api/core';
import { localList, save } from './kv.ts';
import type { Spoken } from './media.ts';

export type Show = { id: string; title: string; author: string; art: string; genre: string; count: number; feed: string };
export type Episode = Spoken & { id: string; showId: string; date: number; about: string };

function jsonp<T>(url: string): Promise<T | null> {
	return new Promise((res) => {
		const cb = '__pc' + Math.random().toString(36).slice(2);
		const s = document.createElement('script');
		const w = window as unknown as Record<string, unknown>;
		let t: ReturnType<typeof setTimeout>;
		const done = (v: T | null) => {
			clearTimeout(t);
			delete w[cb];
			s.remove();
			res(v);
		};
		w[cb] = done;
		s.onerror = () => done(null);
		t = setTimeout(() => done(null), 12000);
		s.src = url + (url.includes('?') ? '&' : '?') + 'callback=' + cb;
		document.head.appendChild(s);
	});
}

/** Feeds sometimes use file names as titles ("01_creation_of_aadam"). */
export const tidy = (t: string | null | undefined) => {
	t = (t || '').trim();
	if (/_/.test(t) && !/\s/.test(t)) {
		t = t.replace(/_/g, ' ').replace(/\s+/g, ' ');
		t = t.charAt(0).toUpperCase() + t.slice(1);
	}
	return t;
};
const big = (u: string | undefined) => (u || '').replace(/\/\d+x\d+(bb)?\.(jpg|png|webp)$/, '/600x600bb.$2');

export const TOPICS = [
	{ key: 'islam', name: 'Islam', term: 'islam', color: '#2e5e4e' },
	{ key: 'math', name: 'Math', term: 'mathematics', color: '#3d4f7a' },
	{ key: 'education', name: 'Education', term: 'education teaching', color: '#7a4b2e' },
	{ key: 'psychology', name: 'Psychology', term: 'psychology', color: '#5b3f7a' },
	{ key: 'history', name: 'History', term: 'history', color: '#6e5a2e' },
	{ key: 'health', name: 'Health', term: 'health', color: '#7a2e3d' }
];

type ItunesRow = { [k: string]: string | number | undefined } & {
	collectionId: number;
	trackId?: number;
	feedUrl?: string;
	collectionName?: string;
	trackName?: string;
	artistName?: string;
	artworkUrl600?: string;
	artworkUrl100?: string;
	artworkUrl160?: string;
	primaryGenreName?: string;
	trackCount?: number;
	episodeUrl?: string;
	trackTimeMillis?: number;
	releaseDate?: string;
	shortDescription?: string;
	description?: string;
	wrapperType?: string;
	kind?: string;
};
export const show = (r: ItunesRow): Show => ({
	id: String(r.collectionId),
	title: r.collectionName || r.trackName || '',
	author: r.artistName || '',
	art: big(r.artworkUrl600 || r.artworkUrl100),
	genre: r.primaryGenreName || '',
	count: r.trackCount || 0,
	feed: r.feedUrl || ''
});

const cache = new Map<string, { at: number; v: unknown }>();
async function memo<T>(key: string, ms: number, fn: () => Promise<T | null>): Promise<T | null> {
	const c = cache.get(key);
	if (c && Date.now() - c.at < ms) return c.v as T;
	const v = await fn();
	if (v) cache.set(key, { at: Date.now(), v });
	return v || (c?.v as T) || null;
}

export async function search(q: string, limit = 25): Promise<Show[]> {
	q = q.trim();
	if (!q) return [];
	return (
		(await memo('s:' + q.toLowerCase() + limit, 6e5, async () => {
			const j = await jsonp<{ results: ItunesRow[] }>(
				`https://itunes.apple.com/search?media=podcast&entity=podcast&limit=${limit}&term=${encodeURIComponent(q)}`
			);
			return j ? (j.results || []).filter((r) => r.collectionId && r.feedUrl).map(show) : null;
		})) || []
	);
}

export const episode = (r: ItunesRow, sh: Show | null): Episode => ({
	id: 'pod:' + r.trackId,
	kind: 'podcast',
	title: tidy(r.trackName) || 'Episode',
	artist: r.collectionName || sh?.title || '',
	album: r.collectionName || sh?.title || '',
	showId: String(r.collectionId || sh?.id || ''),
	art: big(r.artworkUrl600 || r.artworkUrl160 || sh?.art),
	url: r.episodeUrl || '',
	duration: (r.trackTimeMillis || 0) / 1000,
	date: r.releaseDate ? Date.parse(r.releaseDate) : 0,
	about: (r.shortDescription || r.description || '').slice(0, 600),
	ref: 'pod:' + String(r.collectionId || sh?.id || '')
});

const dur = (v: string | null | undefined) => {
	if (!v) return 0;
	if (/^\d+$/.test(v)) return +v;
	return v.split(':').reduce((a, x) => a * 60 + (+x || 0), 0);
};

/** Episodes listed in a show's own RSS feed (some shows only list them there). */
export function parseFeed(xml: string, sh: Show): Episode[] {
	const d = new DOMParser().parseFromString(xml, 'text/xml');
	const tag = (el: Element, n: string) => el.getElementsByTagName(n)[0];
	return [...d.getElementsByTagName('item')]
		.slice(0, 100)
		.map((it): Episode | null => {
			const url = tag(it, 'enclosure')?.getAttribute('url');
			if (!url) return null;
			const guid = tag(it, 'guid')?.textContent || url;
			let h = 0;
			for (const c of guid) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0;
			return {
				id: 'pod:f' + sh.id + 'x' + (h >>> 0).toString(36),
				kind: 'podcast',
				title: tidy(tag(it, 'title')?.textContent) || 'Episode',
				artist: sh.title,
				album: sh.title,
				showId: sh.id,
				art: tag(it, 'itunes:image')?.getAttribute('href') || sh.art,
				url,
				duration: dur(tag(it, 'itunes:duration')?.textContent),
				date: Date.parse(tag(it, 'pubDate')?.textContent || '') || 0,
				about: (tag(it, 'description')?.textContent || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 600),
				ref: 'pod:' + sh.id
			};
		})
		.filter((e): e is Episode => !!e);
}

async function fromFeed(sh: Show): Promise<Episode[]> {
	if (!sh.feed) return [];
	let xml = '';
	try {
		const r = await fetch(sh.feed);
		if (r.ok) xml = await r.text();
	} catch {
		/* most feeds refuse a webview: read it natively */
	}
	if (!xml) xml = await invoke<string>('fof_fetch_feed', { url: sh.feed.replace(/^http:/, 'https:') }).catch(() => '');
	return xml ? parseFeed(xml, sh) : [];
}

/** A show and its latest episodes, newest first. */
export async function episodes(id: string, limit = 60): Promise<{ show: Show | null; episodes: Episode[] }> {
	return (
		(await memo('e:' + id, 9e5, async () => {
			const j = await jsonp<{ results: ItunesRow[] }>(`https://itunes.apple.com/lookup?id=${id}&entity=podcastEpisode&limit=${limit}`);
			if (!j?.results?.length) return null;
			const head = j.results.find((r) => r.wrapperType === 'track' && r.kind === 'podcast') || j.results[0];
			const sh = show(head);
			let eps = j.results.filter((r) => r.wrapperType === 'podcastEpisode' && r.episodeUrl).map((r) => episode(r, sh));
			if (!eps.length && sh.feed) eps = await fromFeed(sh).catch(() => []);
			eps.sort((a, b) => b.date - a.date);
			return { show: sh, episodes: eps };
		})) || { show: null, episodes: [] }
	);
}

// --- subscriptions (on this device) ----------------------------------------------------------
const SUBS = 'fof.pod.subs.v1';
export const subscriptions = () => localList<Show>(SUBS);
export function setSubscribed(sh: Show, on: boolean): Show[] {
	const rest = subscriptions().filter((s) => s.id !== sh.id);
	const next = on ? [sh, ...rest] : rest;
	save(SUBS, next);
	return next;
}
