// Islamic lectures and stories: Muslim Central's human-voiced lectures, free, streamed from their
// podcast feeds. Same catalog and loading order as the FOF web app (app.js `loadMC`): the daily
// rebuild on GitHub first, then the copy that ships with the app, cached on this device.
import { kv } from './kv.ts';
import type { Spoken } from './media.ts';

const MC_RAW = 'https://raw.githubusercontent.com/medfofana9-web/cadence/main/lib/muslimcentral.json';
export const MC_ORDER = ['mc-shady-prophets', 'mc-mufti-menk-prophets', 'mc-yasir-qadhi-prophets', 'mc-sulaimaan-ravat-prophets', 'mc-quran-weekly-prophets', 'mc-mohammed-faqih-prophets', 'mc-ali-albarghouthi-prophets', 'mc-hasan-ali-prophets', 'mc-riad-ouarzazi-prophets', 'mc-abdul-nasir-jangda-prophets', 'mc-yusuf-estes-prophets'];

export type McEpisode = { id: string; title: string; url: string; duration: number; date: number; speaker?: string; art?: string };
export type Series = { id: string; group: string; title: string; author: string; art: string; shelf?: string; episodes: McEpisode[] };
export type Catalog = { built: number; series: Series[] };

/** How the web app named a series on its own page. */
export const seriesTitle = (x: Series) =>
	x.group === 'prophets' ? `Stories of the Prophets · ${x.author}` : x.group === 'khidr' ? 'Musa and al-Khidr' : x.shelf ? x.title : `${x.author}: ${x.title}`;

export type Shelf = { key: string; title: string; sub: string; series: Series[]; byAuthor?: boolean };
/** The web app's shelves, in its order. */
export function shelves(cat: Catalog): Shelf[] {
	const s = cat.series;
	const n = (xs: Series[]) => xs.reduce((a, x) => a + x.episodes.length, 0);
	const pro = s.filter((x) => x.group === 'prophets').sort((a, b) => (MC_ORDER.indexOf(a.id) + 1 || 99) - (MC_ORDER.indexOf(b.id) + 1 || 99));
	const out: Shelf[] = [{ key: 'prophets', title: 'Stories of the Prophets', sub: 'Every series on Muslim Central, from Adam to Isa (AS)', series: pro, byAuthor: true }];
	const menk = s.filter((x) => x.group === 'menk');
	if (menk.length) out.push({ key: 'menk', title: 'Mufti Menk · Short Reminders', sub: `A few minutes each, newest first · ${n(menk)} reminders`, series: menk });
	const khidr = s.filter((x) => x.group === 'khidr');
	if (khidr.length) out.push({ key: 'khidr', title: 'Musa and al-Khidr', sub: `Every lecture on al-Khidr, all speakers · ${n(khidr)}`, series: khidr });
	for (const [g, sub] of [
		['sahaba', 'The Companions of the Prophet ﷺ'],
		['jinn', 'Who they are, what the Quran and Sunnah say'],
		['judgement', 'The Hour, its signs, and what comes after']
	]) {
		const xs = s.filter((x) => x.group === g);
		if (xs.length) out.push({ key: g, title: xs[0].shelf || g, sub: `${sub} · ${n(xs)} lectures`, series: xs });
	}
	const shady = s
		.filter((x) => x.author.toLowerCase().includes('shady') && x.group !== 'prophets')
		.sort((a, b) => ['mc-shady-all', 'mc-shady-quran-stories'].map((i) => (i === a.id ? -1 : i === b.id ? 1 : 0)).find((v) => v) || 0);
	if (shady.length) out.push({ key: 'shady', title: 'Shaykh Shady Alsuleiman', sub: 'His lectures on Muslim Central, newest first', series: shady });
	return out;
}

export function episodesOf(x: Series): Spoken[] {
	const album = seriesTitle(x);
	return x.episodes.map((e) => ({
		url: e.url,
		title: e.title,
		artist: e.speaker || x.author,
		album,
		art: e.art || x.art,
		duration: e.duration,
		kind: 'lecture',
		ref: 'mc:' + x.id
	}));
}

let loading: Promise<Catalog | null> | null = null;
export function catalog(): Promise<Catalog | null> {
	if (loading) return loading;
	loading = (async () => {
		const c = await kv.get<Catalog | null>('mcCatalog', null);
		const fresh = (async () => {
			try {
				const r = await fetch(MC_RAW + '?t=' + Math.floor(Date.now() / 36e5));
				if (r.ok) {
					const j = (await r.json()) as Catalog;
					if (j?.series?.length && (!c || j.built > c.built)) {
						void kv.set('mcCatalog', j);
						return j;
					}
				}
			} catch {
				/* offline: the copy that ships with the app */
			}
			if (c) return c;
			const bundled = (await import('./data/muslimcentral.json')).default as unknown as Catalog;
			return bundled;
		})();
		return c ?? (await fresh);
	})();
	loading.finally(() => setTimeout(() => (loading = null), 36e5));
	return loading;
}
