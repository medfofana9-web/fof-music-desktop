// Set the Vibe: reading a sentence, and putting songs in order for it. On its own so vibe.check.ts
// can run it in Node. No model behind it: words it knows, and the rest is searched as typed.
import { names } from './fit.ts';
import { songKey } from './samesong.ts';

type Row = { video_id: string; title: string; artists: string; duration?: string | null };
export type Shape = 'up' | 'down' | 'wave' | 'flat';
export type Vibe = {
	genres: string[];
	mood: string;
	decade: string;
	/** Minutes, or 0 when a number of songs says it. */
	minutes: number;
	songs: number;
	shape: Shape;
	/** Where it sits when it stays put. */
	energy: 'low' | 'mid' | 'high';
	/** Only yours, only new to you, or both. */
	from: 'both' | 'mine' | 'new';
	/** Your artists it names, and the ones it leaves out. */
	artists: string[];
	without: string[];
	/** What to look for: calm, as asked, lively. */
	ask: { low: string; mid: string; high: string };
	title: string;
	/** What was understood, in a few words each. */
	heard: string[];
};

const GENRES: [string, RegExp][] = [
	['Afrobeats', /\bafro ?-?beats?\b/], ['Amapiano', /\bamapiano\b/], ['Afro house', /\bafro ?-?house\b/], ['Coupé-décalé', /\bcoup[eé] ?-?d[eé]cal[eé]\b/],
	['Zouglou', /\bzouglou\b/], ['Mapouka', /\bmapouka\b/], ['Zoblazo', /\bzoblazo\b/], ['Ndombolo', /\bndombolo\b|\bsoukous\b/], ['Highlife', /\bhigh ?life\b/],
	['Gouyad', /\bgouyad\b/], ['Kompa', /\b[kc]om?n?pas?\b/], ['Zouk', /\bzouk\b/], ['Dancehall', /\bdance ?hall\b/], ['Reggaeton', /\breggaet[oó]n\b/], ['Reggae', /\breggae\b/], ['Soca', /\bsoca\b/],
	['R&B', /\br ?(&|and|n|'n'?) ?b\b|\brnb\b/], ['Neo soul', /\bneo ?-?soul\b/], ['Soul', /(?<!neo.?)\bsoul\b/], ['Funk', /\bfunk\b/], ['Hip-hop', /\bhip ?-?hop\b|\brap\b/], ['Drill', /\bdrill\b/], ['Trap', /\btrap\b/],
	['Gospel', /\bgospel\b|\bworship\b/], ['Nasheeds', /\bnash?eeds?\b/], ['Jazz', /\bjazz\b/], ['Lo-fi', /\blo ?-?fi\b/], ['House', /(?<!afro.?)\bhouse\b(?! ?(party|work|clean|chores))/], ['Pop', /\bpop\b/], ['Country', /\bcountry\b/], ['Rock', /\brock\b/],
	['Latin', /\blatin\b/], ['Salsa', /\bsalsa\b/], ['Bachata', /\bbachata\b/], ['Classical', /\bclassical\b|\bpiano\b/], ['African', /(?<!south )\bafrican\b/]
];
/** Name in a title, what to add to a search, how lively it usually is. */
const MOODS: [string, string, RegExp, 'low' | 'mid' | 'high'][] = [
	['Workout', 'workout', /\bwork ?-?outs?\b|\bgym\b|\blift(ing)?\b|\brun(ning)?\b|\bpractice\b|\bgame ?day\b|\bwarm ?-?ups?\b/, 'high'],
	['Party', 'party', /\bpart(y|ies)\b|\bdanc(e|ing)\b|\bturn up\b|\bclub\b|\bbirthday\b|\bcelebrat/, 'high'],
	['Drive', 'driving', /\bdriv(e|ing)\b|\broad ?-?trip\b|\bcommute\b|\bin the car\b/, 'mid'],
	['Sunday Morning', 'sunday morning', /\bsunday\b/, 'low'],
	['Morning', 'morning', /\bmornings?\b|\bwak(e|ing) up\b|\bcoffee\b/, 'mid'],
	['Dinner', 'dinner', /\bdinner\b|\bdate ?-?night\b/, 'low'],
	['Romance', 'love songs', /\broman(ce|tic)\b|\blove songs?\b|\bsexy\b|\bvalentine/, 'low'],
	['Cookout', 'cookout', /\bcook ?-?outs?\b|\bbbq\b|\bbarbecue\b/, 'high'],
	['Kitchen', 'cooking', /\bcook(ing)?\b|\bkitchen\b/, 'mid'],
	['Clean-Up', 'cleaning', /\bclean(ing)?\b|\bchores\b|\bhouse ?work\b/, 'high'],
	['Focus', 'focus', /\bfocus\b|\bstud(y|ying)\b|\bwork(ing)?\b(?! ?-?out)|\bread(ing)?\b|\bconcentrat/, 'low'],
	['Sleep', 'sleep', /\bsleep(ing)?\b|\bbed ?time\b|\bfall asleep\b/, 'low'],
	['Late Night', 'late night', /\blate ?-?night\b|\bmidnight\b|\bat night\b/, 'low'],
	['Rainy Day', 'rainy day', /\brain(y|ing)?\b/, 'low'],
	['Heartbreak', 'heartbreak', /\bsad\b|\bheart ?-?break\b|\bbreak ?-?up\b/, 'low'],
	['Feel Good', 'feel good', /\bfeel(ing)? good\b|\bhappy\b|\bgood mood\b|\bupbeat\b/, 'high'],
	['Chill', 'chill', /\bchill(ing|ed|ax)?\b|\brelax(ing|ed)?\b|\blaid ?-?back\b|\bunwind\b|\bmellow\b/, 'low']
];
const NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty-five': 45, fifty: 50, ninety: 90 };
const SLOW = /\bslow(er|ly)?\b|\bsoft(er|ly)?\b|\bcalm(er)?\b|\bquiet(er)?\b|\beasy\b|\bgentle\b|\bmellow\b/;
const FAST = /\bfast(er)?\b|\bhype(d)?\b|\bhigh ?-?energy\b|\benerg(y|etic)\b|\bup ?-?beat\b|\bup ?-?tempo\b|\bloud(er)?\b|\bturn(t| up)\b|\blively\b|\bintense\b/;

export function parseVibe(text: string, known: readonly string[] = []): Vibe {
	let t = ` ${text.toLowerCase().normalize('NFC').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim()} `;
	const word = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

	// Artists first: a name can hold a word that means something else.
	const artists: string[] = [];
	const without: string[] = [];
	for (const name of [...known].sort((a, b) => b.length - a.length)) {
		const n = name.toLowerCase();
		if (n.length < 3) continue;
		const hit = new RegExp(`(\\b(?:no|not|without|except|but not|skip)\\s+(?:any\\s+)?)?(?<![\\p{L}\\p{N}])${word(n)}(?![\\p{L}\\p{N}])`, 'u').exec(t);
		if (!hit) continue;
		(hit[1] ? without : artists).push(name);
		t = t.replace(hit[0], ' ');
	}

	const NOT = /\b(?:no|not|without|nothing|skip|avoid)\s+(?:any\s+|too\s+|the\s+)?/.source;
	const noSlow = new RegExp(NOT + `(?:${SLOW.source}|sad)`).test(t);
	const noFast = new RegExp(NOT + `(?:${FAST.source})`).test(t);
	t = t.replace(new RegExp(NOT + `(?:${SLOW.source}|${FAST.source}|sad)(?:\\s+(?:songs?|ones|music|stuff))?`, 'g'), ' ');

	let shape: Shape = 'flat';
	const up = /\bbuild(s|ing)?( it| them)? up\b|\bbuild(s|ing)?\b(?! me)|\b(get|gets|getting|grow|grows|then|end|ending|finish) (up )?(more |on )?(faster|hype|hyped|louder|upbeat|livelier|energetic|high|fast|lively|with a bang)\b|\b(start|starts|starting|begin|begins)( off| out)? (slow|soft|calm|easy|quiet|mellow|chill|low)\w*\b/;
	const down = /\bwind(s|ing)? down\b|\bcool(s|ing)? down\b|\bslow(s|ing)? (it )?down\b|\b(end|ending|finish|then|gets?|getting) (slow|soft|calm|quiet|mellow|chill|slower|softer|calmer)\w*\b|\b(start|starts|starting|begin)( off| out)? (fast|hype|hyped|high|upbeat|loud|strong|lively)\b/;
	const isUp = up.test(t);
	const isDown = down.test(t);
	if (isUp && isDown && /\bthen\b|\band\b|,/.test(t)) shape = 'wave';
	else if (isUp) shape = 'up';
	else if (isDown) shape = 'down';
	const flatText = shape === 'flat' ? t : t.replace(up, ' ').replace(down, ' ');

	const genres = GENRES.filter(([, re]) => re.test(t)).map(([g]) => g);
	const m = MOODS.find(([, , re]) => re.test(flatText));
	const dec = /\b(?:19|20)?([5-9]0|00|10|20)'?s\b/.exec(t);
	const decade = dec ? (dec[1] === '00' ? '2000s' : dec[1] === '10' ? '2010s' : dec[1] === '20' ? '2020s' : `${dec[1]}s`) : /\bold ?-?school\b|\bthrow ?-?backs?\b/.test(t) ? 'Throwback' : '';

	const n = '(\\d+(?:\\.\\d+)?|' + Object.keys(NUM).sort((a, b) => b.length - a.length).join('|') + ')';
	const val = (s: string) => NUM[s] ?? Number(s);
	let minutes = 0;
	const h = new RegExp(`\\b${n}(?: and a half|\\.5)?[ -]*(?:hours?|hrs?|h)\\b( and a half)?`).exec(t);
	if (/\bhalf (an |a )?hour\b/.test(t)) minutes += 30;
	else if (h) minutes += val(h[1]) * 60 + (/and a half/.test(h[0]) ? 30 : 0);
	const min = new RegExp(`\\b${n}[ -]*(?:minutes?|mins?)\\b`).exec(t);
	if (min) minutes += val(min[1]);
	const c = new RegExp(`\\b${n} (?:\\p{L}+ )?(?:songs|tracks)\\b`, 'u').exec(t);
	const songs = c && !minutes ? Math.min(100, Math.max(5, val(c[1]))) : 0;
	minutes = Math.min(480, minutes && Math.max(10, minutes));

	const energy = noSlow || (FAST.test(flatText) && !noFast) ? 'high' : noFast || SLOW.test(flatText) ? 'low' : (m?.[3] ?? 'mid');
	const from = /\b(only|just|all) (my|mine|songs i|what i)\b|\bmy (own )?(songs|music|playlists?|library)\b|\bi already (have|know)\b/.test(t) ? 'mine' : /\b(new music|new to me|new songs|discover|never heard|haven't heard)\b/.test(t) ? 'new' : 'both';

	// What to search: the known words, or the sentence itself when none is known.
	const plain = t.replace(new RegExp(`\\b${n}[ -]*(hours?|hrs?|minutes?|mins?|songs|tracks)\\b`, 'g'), ' ').replace(/\b(for|a|an|the|some|with|and|play|me|give|make|want|i|to|of|my|music|songs?|playlist|something|that|please)\b/g, ' ').replace(/[^\p{L}\p{N}&' ]/gu, ' ').replace(/\s+/g, ' ').trim();
	const base = [decade.toLowerCase(), genres.slice(0, 2).join(' ')].filter(Boolean).join(' ');
	const mid = [base, m?.[1]].filter(Boolean).join(' ') || plain || (energy === 'low' ? 'chill' : energy === 'high' ? 'party' : 'feel good');
	const root = base || (m ? m[1] : plain) || mid;
	const ask = { low: `slow chill ${root}`, mid, high: `upbeat party ${root}` };

	const g = genres.slice(0, 2).join(' and ');
	const cap = (s: string) => s.replace(/^\p{L}/u, (x) => x.toUpperCase());
	const lead = [decade, g].filter(Boolean).join(' ');
	const title = [lead || (artists.length && artists[0]), m?.[0]].filter(Boolean).join(' ') || cap(text.trim().replace(/[.!?]+$/, '')).slice(0, 40) || 'My Vibe';
	const time = minutes ? (minutes % 60 ? (minutes > 60 ? `${Math.floor(minutes / 60)} hr ${minutes % 60} min` : `${minutes} min`) : `${minutes / 60} hr`) : songs ? `${songs} songs` : '';
	const heard = [
		...(decade ? [decade] : []), ...genres, ...(m ? [m[0]] : []), ...artists, ...without.map((a) => `No ${a}`), ...(time ? [time] : []),
		...(shape === 'up' ? ['Builds up'] : shape === 'down' ? ['Winds down'] : shape === 'wave' ? ['Up, then down'] : noSlow ? ['Nothing slow'] : noFast ? ['Nothing loud'] : []),
		...(from === 'mine' ? ['Only yours'] : from === 'new' ? ['New to you'] : [])
	];
	return { genres, mood: m?.[0] ?? '', decade, minutes, songs, shape, energy, from, artists, without, ask, title, heard };
}

// --- choosing and ordering ----------------------------------------------------------------------

export const secondsOf = (s: Row) => (/^[\d:]+$/.test(s.duration ?? '') ? s.duration!.split(':').reduce((n, p) => n * 60 + Number(p), 0) : 0);

/** The lists found for each part, and your own songs. */
export type Found<T> = { low: T[][]; mid: T[][]; high: T[][]; mine: T[] };
export type Chosen<T> = { song: T; mine: boolean; level: number };

const MIX = /\b(dj ?mix|mixtape|full album|non ?-?stop|megamix|\d+ hours?|mix 20\d\d|playlist)\b/i;

/** The songs, in order. A song's level comes from the lists it was found in; one of yours belongs
 *  when the lists hold it, or enough of its artist. */
export function choose<T extends Row>(v: Vibe, found: Found<T>, love: (s: T) => number, keep: (s: T) => boolean): Chosen<T>[] {
	const LEVEL = { low: 0, mid: 0.5, high: 1 } as const;
	const parts = (v.shape === 'flat' ? ['mid'] : ['low', 'mid', 'high']) as ('low' | 'mid' | 'high')[];
	type Sum = { n: number; level: number };
	const bySong = new Map<string, Sum & { song: T }>();
	const byArtist = new Map<string, Sum>();
	for (const p of parts)
		for (const list of found[p]) {
			const once = new Set<string>();
			for (const s of list) {
				const key = songKey(s) || s.video_id;
				if (once.has(key)) continue;
				once.add(key);
				const x = bySong.get(key) ?? { n: 0, level: 0, song: s };
				bySong.set(key, { song: x.song, n: x.n + 1, level: x.level + LEVEL[p] });
				for (const a of names(s.artists)) {
					const y = byArtist.get(a) ?? { n: 0, level: 0 };
					byArtist.set(a, { n: y.n + 1, level: y.level + LEVEL[p] });
				}
			}
		}
	const without = new Set(v.without.map((a) => a.toLowerCase()));
	const wanted = new Set(v.artists.map((a) => a.toLowerCase()));
	const fine = (s: T) => {
		const len = secondsOf(s);
		return keep(s) && !names(s.artists).some((a) => without.has(a)) && !MIX.test(s.title) && !(len && (len < 60 || len > 600));
	};
	const pool = new Map<string, Chosen<T> & { w: number }>();
	for (const s of found.mine) {
		const key = songKey(s) || s.video_id;
		if (pool.has(key) || !fine(s)) continue;
		const own = names(s.artists);
		const hit = bySong.get(key);
		const art = own.map((a) => byArtist.get(a)).filter((x): x is Sum => !!x).sort((a, b) => b.n - a.n)[0];
		const named = own.some((a) => wanted.has(a));
		if (!hit && !named && !(art && art.n >= 2)) continue;
		if (v.from === 'new') continue;
		const level = hit ? hit.level / hit.n : art ? art.level / art.n : 0.5;
		pool.set(key, { song: s, mine: true, level, w: 2 + (hit ? 1.5 : 0) + (named ? 2 : 0) + Math.min(1, (art?.n ?? 0) / 8) + love(s) });
	}
	const own = pool.size;
	if (v.from !== 'mine')
		for (const [key, x] of bySong) {
			if (pool.has(key) || !fine(x.song)) continue;
			const named = names(x.song.artists).some((a) => wanted.has(a));
			pool.set(key, { song: x.song, mine: false, level: x.level / x.n, w: x.n * 0.8 + (named ? 2 : 0) + love(x.song) });
		}

	const target = v.minutes * 60;
	const full = (n: number, secs: number) => (target ? secs >= target - 90 : n >= (v.songs || 30));
	// A fifth of it new at least, when both are welcome and there is something new to give.
	const ranked = [...pool.values()].sort((a, b) => b.w - a.w);
	const per = new Map<string, number>();
	const picked: (Chosen<T> & { w: number })[] = [];
	const used = new Set<T>();
	let secs = 0;
	for (let cap = 2; cap <= 12 && !full(picked.length, secs); cap += cap < 4 ? 1 : 4)
		for (let i = 0; i < ranked.length && !full(picked.length, secs); i++) {
			const nextNew = v.from === 'both' && own && picked.length % 5 === 4;
			const c = nextNew ? (ranked.find((r) => !r.mine && !used.has(r.song) && (per.get(names(r.song.artists)[0]) ?? 0) < cap) ?? ranked[i]) : ranked[i];
			const a = names(c.song.artists)[0] ?? '';
			const room = wanted.has(a) ? cap * 3 : cap;
			if (used.has(c.song) || (per.get(a) ?? 0) >= room) continue;
			used.add(c.song);
			per.set(a, (per.get(a) ?? 0) + 1);
			picked.push(c);
			secs += secondsOf(c.song) || 210;
			if (nextNew && c !== ranked[i]) i--;
		}
	return arrange(picked, v.shape).map(({ song, mine, level }) => ({ song, mine, level }));
}

/** Calm to lively, the other way, there and back, or just well spread; never the same artist twice
 *  running where it can be helped. */
export function arrange<C extends { song: Row; level: number }>(list: readonly C[], shape: Shape): C[] {
	const up = list.map((c, i) => ({ c, i })).sort((a, b) => a.c.level - b.c.level || a.i - b.i).map((x) => x.c);
	let out: C[];
	if (shape === 'flat') out = [...list];
	else if (shape === 'up') out = up;
	else if (shape === 'down') out = up.reverse();
	else {
		out = [];
		const tail: C[] = [];
		up.forEach((c, i) => (i % 3 === 2 ? tail.unshift(c) : out.push(c)));
		out.push(...tail);
	}
	const lead = (c: C) => names(c.song.artists)[0];
	for (let i = 1; i < out.length; i++) {
		if (lead(out[i]) !== lead(out[i - 1])) continue;
		// The nearest one that breaks the run without leaving its part of the evening.
		const j = out.findIndex((c, k) => k > i && k < i + 8 && lead(c) !== lead(out[i - 1]));
		if (j > 0) out.splice(i, 0, out.splice(j, 1)[0]);
	}
	return out;
}
