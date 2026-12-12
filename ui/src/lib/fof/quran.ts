// The Quran: text, translation and reciters, ported from the FOF web app (lib/quran.js, feysal.js,
// barrett.js) with the same sources:
//  - api.alquran.cloud: surah list, Arabic (Uthmani) + Saheeh International text, one recording per verse
//  - mp3quran.net: 240+ reciters, one recording per surah, verse timings for most
//  - archive.org: Imam Feysal Mohammed's surahs; buzzsprout.com: Sean Barrett's "Quran in English"
import { cached, getJson } from './kv.ts';
import { BARRETT_RAW, FEYSAL_RAW } from './catalogs.ts';
import { cover, type Spoken } from './media.ts';

const AQ = 'https://api.alquran.cloud/v1';
const MQ = 'https://mp3quran.net/api/v3';

export type Surah = {
	number: number;
	name: string;
	englishName: string;
	englishNameTranslation: string;
	numberOfAyahs: number;
	revelationType: string;
};
export type Ayah = { n: number; g: number; ar: string; en: string; page: number; juz: number };
export type Reciter = {
	id: string;
	name: string;
	kind: 'verse' | 'surah';
	style: string;
	follows: boolean;
	server?: string;
	surahs?: string;
	read?: number;
	urls?: Record<number, string>;
	english?: boolean;
};

export const surahs = () => cached<Surah[]>('q-surahs', 365, async () => (await getJson<{ data: Surah[] }>(AQ + '/surah')).data);

/** Arabic, English (Saheeh International), page and juz for every verse of a surah. The Bismillah
 *  is shown once above the surah, so it is taken off verse 1 (except Al-Fatiha, where it is verse 1). */
export const text = (n: number) =>
	cached<Ayah[]>('q-text-' + n, 365, async () => {
		type Ed = { ayahs: { numberInSurah: number; number: number; text: string; page: number; juz: number }[] };
		const [ar, en] = (await getJson<{ data: Ed[] }>(`${AQ}/surah/${n}/editions/quran-uthmani,en.sahih`)).data;
		return ar.ayahs.map((a, i) => {
			let t = a.text;
			if (n !== 1 && a.numberInSurah === 1 && /^بِسْمِ/.test(t)) t = t.split(' ').slice(4).join(' ');
			return { n: a.numberInSurah, g: a.number, ar: t, en: en.ayahs[i]?.text || '', page: a.page, juz: a.juz };
		});
	});

/** Per-verse audio for a verse-by-verse reciter. */
export const verseAudio = (n: number, ed: string) =>
	cached<string[]>(`q-va-${n}-${ed}`, 60, async () =>
		(await getJson<{ data: { ayahs: { audio: string }[] } }>(`${AQ}/surah/${n}/${ed}`)).data.ayahs.map((a) => a.audio)
	);

const VERSE_NAMES: Record<string, string> = {
	'ar.alafasy': 'Mishary Alafasy',
	'ar.abdulsamad': 'Abdul Basit Abdul Samad',
	'ar.husary': 'Mahmoud Khalil Al-Husary',
	'ar.husarymujawwad': 'Mahmoud Khalil Al-Husary',
	'ar.mahermuaiqly': 'Maher Al-Muaiqly',
	'ar.abdurrahmaansudais': 'Abdul Rahman Al-Sudais',
	'ar.saoodshuraym': 'Saud Al-Shuraim',
	'ar.shaatree': 'Abu Bakr Al-Shatri',
	'ar.ahmedajamy': 'Ahmed Al-Ajmi',
	'ar.hudhaify': 'Ali Al-Hudhaifi',
	'ar.muhammadayyoub': 'Muhammad Ayyub',
	'ar.muhammadjibreel': 'Muhammad Jibreel',
	'ar.abdullahbasfar': 'Abdullah Basfar',
	'ar.hanirifai': 'Hani Ar-Rifai',
	'ar.ibrahimakhbar': 'Ibrahim Al-Akhdar',
	'ar.aymanswoaid': 'Ayman Suwaid',
	'ar.minshawi': 'Mohamed Siddiq Al-Minshawi'
};
const key = (name: string) => {
	const w = name
		.toLowerCase()
		.replace(/[^a-z ]/g, ' ')
		.split(/\s+/)
		.filter((x) => x && !/^(al|as|ash|ar|az|abu|bin|ibn|sheikh|shaik|shaikh|mohammed|muhammad|mohammad|mohamed|abdul|abdel|abd)$/.test(x));
	return (w.pop() || '').replace(/^(al|as|ash|ar|az)/, '').replace(/(.)\1/g, '$1').replace(/[iy]$/, '').slice(0, 4);
};
const slug = (s: string) => s.replace(/^https?:\/\/[^/]+\/audio\//, '').replace(/\/$/, '');

// --- Sean Barrett: the Quran in English ------------------------------------------------------
const BARRETT_BASE = 'https://www.buzzsprout.com/1764986/episodes/';
const barrettRows = BARRETT_RAW.split(';').map((r) => r.split('|'));
export const BARRETT = { name: 'Sean Barrett', title: 'Quran in English', about: 'Translated by Maulana Wahiduddin Khan. Read by Sean Barrett. From Goodword Books.' };
const barrettUrls = Object.fromEntries(barrettRows.slice(1, 115).map(([s], i) => [i + 1, BARRETT_BASE + s + '.mp3']));
export const barrettReciter: Reciter = {
	id: 'en:sean-barrett',
	name: BARRETT.name,
	kind: 'surah',
	style: 'English',
	urls: barrettUrls,
	server: '',
	surahs: Object.keys(barrettUrls).join(','),
	read: 0,
	follows: true,
	english: true
};
/** The whole shelf, introduction to closing, one episode per surah. */
export const barrettEpisodes = (): Spoken[] =>
	barrettRows.map(([s, sec, title], i) => ({
		url: BARRETT_BASE + s + '.mp3',
		title,
		artist: BARRETT.name,
		album: BARRETT.title,
		duration: +sec,
		kind: 'quran',
		ref: qref(barrettReciter.id, i >= 1 && i <= 114 ? i : 0),
		art: cover(BARRETT.title, '', ['#14201c', '#cfe3d6'])
	}));

// --- Imam Feysal Mohammed --------------------------------------------------------------------
export const FEYSAL = 'Imam Feysal Mohammed';
export const FEYSAL_ALBUMS = [
	{ k: 'complete', title: 'Quran Recitation', tab: 'Recitation' },
	{ k: 'visual', title: 'Visual Recitation', tab: 'Visual' },
	{ k: 'translation', title: 'With English Translation', tab: 'Translation' }
] as const;
export type FeysalTrack = { vid: string; title: string; duration: number; art: string; album: string };
/** His recitations on YouTube, by album: they play through the app's own YouTube engine. */
export function feysalAlbum(k: string): FeysalTrack[] {
	const a = FEYSAL_ALBUMS.find((x) => x.k === k) ?? FEYSAL_ALBUMS[0];
	return (FEYSAL_RAW[a.k] || '').split(';').map((row) => {
		const [vid, surah, sec] = row.split('|');
		return { vid, title: 'Surah ' + surah, duration: +sec, art: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`, album: a.title };
	});
}
const feysalArchive: Reciter = {
	id: 'ia:imam-faisal-muhammad',
	name: FEYSAL,
	kind: 'surah',
	server: 'https://archive.org/download/imam-faisal-muhammad/',
	style: '',
	surahs: '1,2,3,9,12,18,19,20,36,44,67,71,72,76,77',
	read: 0,
	follows: false
};

type MqReciter = { name: string; moshaf: { name: string; server: string; surah_list: string }[] };
/** Every reciter we can play, in the web app's order: Imam Feysal, Sean Barrett, the verse-by-verse
 *  reciters, then mp3quran.net's list without duplicates. */
export function mergeReciters(mq: MqReciter[], reads: { id: number; folder_url: string }[]): Reciter[] {
	const out: Reciter[] = Object.entries(VERSE_NAMES)
		.filter(([id]) => id !== 'ar.minshawi')
		.map(([id, name]) => ({ id, name, kind: 'verse', style: /mujawwad/.test(id) ? 'Mujawwad' : '', follows: true }));
	const timing = new Map(reads.map((r) => [slug(r.folder_url), r.id]));
	const taken = new Set(out.filter((r) => !r.style).map((r) => key(r.name)));
	for (const r of mq)
		for (const m of r.moshaf) {
			const hafs = /Hafs/.test(m.name);
			const muj = /Mojawwad|Mujawwad/i.test(m.name);
			if (hafs && !muj && taken.has(key(r.name))) continue;
			const style = [muj ? 'Mujawwad' : '', hafs ? '' : m.name.match(/Rewayat (\w+)/)?.[1] || ''].filter(Boolean).join(' · ');
			const read = timing.get(slug(m.server)) || 0;
			out.push({ id: 'mq:' + slug(m.server), name: r.name.replace(/\s+/g, ' ').trim(), kind: 'surah', server: m.server, style, surahs: m.surah_list, read, follows: !!read });
		}
	out.unshift(feysalArchive);
	out.splice(1, 0, barrettReciter);
	return out;
}

export const reciters = () =>
	cached<Reciter[]>('q-reciters-v4', 7, async () => {
		let mq: MqReciter[] = [];
		let reads: { id: number; folder_url: string }[] = [];
		try {
			[mq, reads] = await Promise.all([
				getJson<{ reciters: MqReciter[] }>(MQ + '/reciters?language=eng').then((d) => d.reciters),
				getJson<{ id: number; folder_url: string }[]>(MQ + '/ayat_timing/reads')
			]);
		} catch {
			/* the built-in reciters still play */
		}
		return mergeReciters(mq, reads);
	});

/** When each verse starts and ends in a whole-surah recording (milliseconds). */
export const timing = (read: number, n: number) =>
	cached<[number, number][]>(`q-t-${read}-${n}`, 120, async () =>
		(await getJson<{ start_time: number; end_time: number }[]>(`${MQ}/ayat_timing?surah=${n}&read=${read}`)).map((x) => [x.start_time, x.end_time])
	);
export const surahUrl = (r: Reciter, n: number) => (r.urls ? r.urls[n] : (r.server || '') + String(n).padStart(3, '0') + '.mp3');
export const has = (r: Reciter, n: number) => r.kind === 'verse' || (',' + r.surahs + ',').includes(',' + n + ',');
/** The verse a whole-surah recording is on at `ms`, from its timing table. */
export function verseAt(t: [number, number][], ms: number): number {
	for (let i = t.length - 1; i >= 0; i--) if (t[i][0] <= ms) return i + 1;
	return 0;
}

export const DEFAULT_RECITER = 'ar.alafasy';
export const FALLBACK_RECITER: Reciter = { id: DEFAULT_RECITER, name: 'Mishary Alafasy', kind: 'verse', style: '', follows: true };

export const DAILY: [number, number][] = [[2, 286], [2, 255], [94, 5], [94, 6], [65, 3], [2, 152], [13, 28], [3, 139], [39, 53], [2, 186], [40, 60], [29, 69], [8, 46], [16, 128], [20, 114], [3, 173], [9, 51], [12, 87], [21, 87], [25, 63], [31, 18], [33, 41], [49, 13], [55, 13], [57, 4], [64, 11], [67, 2], [93, 3], [93, 5], [2, 45], [2, 153], [3, 159], [4, 28], [6, 162], [11, 88], [14, 7], [17, 24], [28, 24], [30, 21], [35, 2], [42, 30], [50, 16], [2, 201], [3, 8], [7, 156], [18, 10], [20, 25], [23, 118], [46, 15], [59, 22]];
export const verseOfDay = (at = Date.now()) => DAILY[Math.floor(at / 864e5) % DAILY.length];
export const verse = (s: number, v: number) =>
	cached<{ s: number; v: number; ar: string; en: string; name: string }>(`q-v-${s}-${v}`, 365, async () => {
		const [a, e] = (await getJson<{ data: { text: string; surah: { englishName: string } }[] }>(`${AQ}/ayah/${s}:${v}/editions/quran-uthmani,en.sahih`)).data;
		return { s, v, ar: a.text, en: e.text, name: a.surah.englishName };
	});

export const arNum = (n: number) => Number(n).toLocaleString('ar-EG');
export const surahCover = (s: Pick<Surah, 'englishName' | 'name'>) =>
	cover(s.englishName, s.name.replace(/^سُورَةُ\s*/, ''), ['#13201b', '#dcc795']);

/** What to queue for a surah from `from` (verse) with reciter `r`: one row per verse for a
 *  verse-by-verse reciter, otherwise this surah and the following ones he recorded, so playback
 *  runs on through the Quran. */
export async function queueFor(r: Reciter, list: Surah[], n: number, from = 1): Promise<{ items: Spoken[]; start: number }> {
	const s = list[n - 1];
	if (!s) return { items: [], start: 0 };
	if (r.kind === 'verse') {
		const urls = await verseAudio(n, r.id);
		const art = surahCover(s);
		const items = urls.map((url, i) => ({
			url,
			title: `${s.englishName} · ${i + 1}`,
			artist: r.name,
			album: 'Quran',
			art,
			kind: 'quran' as const,
			ref: qref(r.id, n, i + 1)
		}));
		return { items, start: Math.max(0, Math.min(items.length - 1, from - 1)) };
	}
	const items: Spoken[] = [];
	for (const x of list.slice(n - 1)) {
		if (!has(r, x.number)) continue;
		items.push({
			url: surahUrl(r, x.number),
			title: x.englishName,
			artist: r.name,
			album: r.english ? BARRETT.title : 'Quran',
			art: surahCover(x),
			kind: 'quran',
			ref: qref(r.id, x.number)
		});
		if (items.length >= 114) break;
	}
	return { items, start: 0 };
}

/** Where a queued Quran item sits: `quran:<surah>:<verse or 0>:<reciter id>` (reciter last: its id
 *  can hold colons, an mp3quran server address). */
export const qref = (reciter: string, surah: number, verse = 0) => `quran:${surah}:${verse}:${reciter}`;
export function parseRef(ref: string | undefined): { reciter: string; surah: number; verse: number } | null {
	const m = /^quran:(\d+):(\d+):(.+)$/.exec(ref || '');
	return m ? { surah: +m[1], verse: +m[2], reciter: m[3] } : null;
}
