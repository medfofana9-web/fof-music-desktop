// FOF's taste engine: learns what you like from how you listen, on this device, for free.
//
// Signals: plays (Rust counts them, listening_stats), likes and dislikes (ratings), and skips
// (a song left in its first 30 s / 40 %, noted here). From them each artist gets a score, and the
// For You page builds mixes and playlists out of YouTube Music radios seeded on what scores highest,
// then filters out what you skip or dislike. Nothing leaves the device.
import * as api from '$lib/api';
import type { SongItem, TopArtist, TopSong } from '$lib/api';

const KEY = 'fof:taste:v1';
const DAY = 86400;

type Memory = {
	/** videoId → times skipped early. */
	skips: Record<string, number>;
	/** artist name (lower case) → early skips. */
	skipArtists: Record<string, number>;
	/** videoIds disliked / liked from anywhere in the app. */
	disliked: Record<string, true>;
	liked: Record<string, true>;
	/** artist name (lower case) → disliked songs by them. */
	dislikedArtists: Record<string, number>;
	/** Songs you tapped "Not for me" on in For You. */
	hidden: Record<string, true>;
};

function load(): Memory {
	const empty: Memory = { skips: {}, skipArtists: {}, disliked: {}, liked: {}, dislikedArtists: {}, hidden: {} };
	try {
		return { ...empty, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
	} catch {
		return empty;
	}
}

export const taste = $state({ memory: load(), ready: false });

function save() {
	try {
		localStorage.setItem(KEY, JSON.stringify($state.snapshot(taste.memory)));
	} catch {
		/* storage full or unavailable: the engine still works for this session */
	}
}

const firstArtist = (artists: string | undefined) => (artists ?? '').split(/,|&| x | feat\.? /i)[0].trim().toLowerCase();

/** Called when a track gives way to the next one: an early exit counts as a skip. */
export function noteTrackChange(prev: { videoId: string; artists?: string } | null, position: number, duration: number) {
	if (!prev?.videoId || !duration || position <= 0) return;
	if (position < Math.min(30, duration * 0.4)) {
		const m = taste.memory;
		m.skips[prev.videoId] = (m.skips[prev.videoId] ?? 0) + 1;
		const a = firstArtist(prev.artists);
		if (a) m.skipArtists[a] = (m.skipArtists[a] ?? 0) + 1;
		save();
	}
}

/** Likes and dislikes, from every rating change in the app. */
export function noteRating(song: { video_id: string; artists?: string }, rating: string) {
	const m = taste.memory;
	const a = firstArtist(song.artists);
	delete m.liked[song.video_id];
	if (m.disliked[song.video_id] && a) m.dislikedArtists[a] = Math.max(0, (m.dislikedArtists[a] ?? 1) - 1);
	delete m.disliked[song.video_id];
	if (rating === 'like') m.liked[song.video_id] = true;
	if (rating === 'dislike') {
		m.disliked[song.video_id] = true;
		if (a) m.dislikedArtists[a] = (m.dislikedArtists[a] ?? 0) + 1;
	}
	save();
}

/** "Not for me" on a suggestion: hidden from For You, and counts against the artist like a skip. */
export function hideSuggestion(song: SongItem) {
	const m = taste.memory;
	m.hidden[song.video_id] = true;
	const a = firstArtist(song.artists);
	if (a) m.skipArtists[a] = (m.skipArtists[a] ?? 0) + 2;
	save();
}

// --- the profile --------------------------------------------------------------------------------

export type Profile = {
	recent: TopSong[];
	allTime: TopSong[];
	artists: (TopArtist & { score: number })[];
	/** Every song you have played, so Discover can leave them out. */
	heard: Set<string>;
};

let cached: { at: number; p: Profile } | null = null;

export async function profile(force = false): Promise<Profile> {
	if (!force && cached && Date.now() - cached.at < 5 * 60_000) return cached.p;
	const now = Math.floor(Date.now() / 1000);
	const [recent, all] = await Promise.all([api.listeningStats(now - 30 * DAY, undefined, 100), api.listeningStats(0, undefined, 100)]);
	const m = taste.memory;
	const recentPlays = new Map(recent.topArtists.map((a) => [a.name.toLowerCase(), a.plays]));
	const artists = all.topArtists
		.map((a) => {
			const k = a.name.toLowerCase();
			const score = a.plays + 2 * (recentPlays.get(k) ?? 0) - 1.5 * (m.skipArtists[k] ?? 0) - 6 * (m.dislikedArtists[k] ?? 0);
			return { ...a, score };
		})
		.filter((a) => a.score > 0)
		.sort((x, y) => y.score - x.score);
	const heard = new Set([...all.topSongs, ...recent.topSongs].map((t) => t.song.video_id));
	const p = { recent: recent.topSongs, allTime: all.topSongs, artists, heard };
	cached = { at: Date.now(), p };
	taste.ready = true;
	return p;
}

// --- building lists -------------------------------------------------------------------------------

/** Would you want this? Leaves out what you dislike, skip a lot, or hid. */
export function welcome(s: SongItem): boolean {
	const m = taste.memory;
	if (m.disliked[s.video_id] || m.hidden[s.video_id]) return false;
	if ((m.skips[s.video_id] ?? 0) >= 2) return false;
	const a = firstArtist(s.artists);
	if ((m.dislikedArtists[a] ?? 0) >= 2) return false;
	if ((m.skipArtists[a] ?? 0) >= 6) return false;
	return true;
}

async function radio(kind: 'song' | 'artist', id: string): Promise<SongItem[]> {
	try {
		const r = await api.radioPreview(kind, id);
		return Array.isArray(r) ? r : [];
	} catch {
		return [];
	}
}

/** Round-robin several lists into one, so no single seed takes over; no repeats. */
function blend(lists: SongItem[][], limit: number, keep: (s: SongItem) => boolean): SongItem[] {
	const out: SongItem[] = [];
	const seen = new Set<string>();
	lists = lists.filter(Array.isArray);
	for (let i = 0; out.length < limit && lists.some((l) => i < l.length); i++) {
		for (const l of lists) {
			const s = l[i];
			if (!s || seen.has(s.video_id) || !keep(s)) continue;
			seen.add(s.video_id);
			out.push(s);
			if (out.length >= limit) break;
		}
	}
	return out;
}

const pick = <T,>(xs: T[], n: number) => xs.slice().sort(() => Math.random() - 0.5).slice(0, n);

export type Mix = { id: string; title: string; why: string; songs: SongItem[]; art: string[] };

const art = (songs: SongItem[]) => songs.filter((s) => s.thumbnail).slice(0, 4).map((s) => s.thumbnail!);

/** The For You page's mixes, from your profile. */
export async function buildMixes(): Promise<Mix[]> {
	const p = await profile();
	const mixes: Mix[] = [];
	const seeds = pick(p.recent.slice(0, 15).length ? p.recent.slice(0, 15) : p.allTime.slice(0, 15), 3);
	const seedRadios = await Promise.all(seeds.map((t) => radio('song', t.song.video_id)));

	const mine = blend(seedRadios, 40, welcome);
	if (mine.length)
		mixes.push({
			id: 'your-mix',
			title: 'Your Mix',
			why: `Built around ${seeds.map((t) => t.song.title).slice(0, 2).join(' and ')}`,
			songs: mine,
			art: art(mine)
		});

	const fresh = blend(seedRadios, 30, (s) => welcome(s) && !p.heard.has(s.video_id) && !taste.memory.liked[s.video_id]);
	if (fresh.length >= 8)
		mixes.push({ id: 'discover', title: 'Discover', why: "Songs you haven't played yet, close to what you love", songs: fresh, art: art(fresh) });

	for (const a of p.artists.filter((x) => x.id && !x.id.startsWith('LOCAL')).slice(0, 3)) {
		const songs = blend([await radio('artist', a.id!)], 35, welcome);
		if (songs.length >= 8) mixes.push({ id: 'artist-' + a.id, title: `${a.name} and more`, why: `Because you play ${a.name} a lot`, songs, art: art(songs) });
	}

	const lately = p.recent.map((t) => t.song).filter(welcome).slice(0, 30);
	if (lately.length >= 6) mixes.push({ id: 'rotation', title: 'On rotation', why: 'What you keep coming back to this month', songs: lately, art: art(lately) });

	const recentIds = new Set(p.recent.map((t) => t.song.video_id));
	const rediscover = p.allTime.filter((t) => !recentIds.has(t.song.video_id) && t.plays >= 3).map((t) => t.song).filter(welcome).slice(0, 30);
	if (rediscover.length >= 6)
		mixes.push({ id: 'rediscover', title: 'Rediscover', why: "Old favourites you haven't played in a while", songs: rediscover, art: art(rediscover) });

	return mixes;
}

// --- the mix for right now ----------------------------------------------------------------------

const MOMENT_KEY = 'fof:moment:v1';
/** Local hours each part of the day covers; Night runs past midnight. */
const PARTS = [
	{ name: 'Morning', from: 5, to: 12 },
	{ name: 'Afternoon', from: 12, to: 17 },
	{ name: 'Evening', from: 17, to: 21 },
	{ name: 'Night', from: 21, to: 5 }
] as const;

/** This part of this day: "Thursday Night" is still Thursday's at 1 AM on Friday. */
export function momentAt(now = new Date()) {
	const h = now.getHours();
	const part = PARTS.find((p) => (p.from < p.to ? h >= p.from && h < p.to : h >= p.from || h < p.to))!;
	const day = new Date(now);
	if (h < 5) day.setDate(day.getDate() - 1);
	const title = `${day.toLocaleDateString('en-US', { weekday: 'long' })} ${part.name}`;
	return { id: `moment-${day.getFullYear()}-${day.getMonth() + 1}-${day.getDate()}-${part.name}`, title, part };
}

/** The mix already made for right now, so Home draws it with its first frame. */
function lastMoment(): Mix | null {
	try {
		const m = JSON.parse(localStorage.getItem(MOMENT_KEY) ?? 'null') as Mix | null;
		return m && m.id === momentAt().id && m.songs?.length ? m : null;
	} catch {
		return null;
	}
}

function keepMoment(m: Mix) {
	try {
		localStorage.setItem(MOMENT_KEY, JSON.stringify(m));
	} catch {
		/* storage full: it is made again next time */
	}
}

/** Home's mix for this part of the day; null while these hours haven't heard enough of you. */
export const moment = $state<{ mix: Mix | null }>({ mix: lastMoment() });
let building = '';

/** Bring [`moment`] up to now: what you play at these hours, then songs close to it. Your own songs
 *  are on this device, so the card is there at once and the rest joins it. */
export async function refreshMoment() {
	const now = momentAt();
	if (moment.mix && moment.mix.id !== now.id) moment.mix = null;
	if (building === now.id || lastMoment()) return;
	building = now.id;
	try {
		await buildMoment(now);
	} catch {
		/* no stats on this device yet */
	} finally {
		building = '';
	}
}

async function buildMoment({ id, title, part }: ReturnType<typeof momentAt>) {
	const until = Math.floor(Date.now() / 1000);
	const rows = await api.recapHourSongs(until - 60 * DAY, until, part.from, part.to, 40);
	const own = rows.map((t) => t.song).filter(welcome);
	if (own.length < 4) return;
	const covers = [...new Set(own.map((s) => s.thumbnail).filter((x): x is string => !!x))].slice(0, 4);
	const mix: Mix = { id, title, why: 'What you play around now', songs: own, art: covers };
	const show = (m: Mix) => {
		if (momentAt().id === id) moment.mix = m;
	};
	show(mix);
	const radios = (await Promise.all(own.slice(0, 3).map((s) => radio('song', s.video_id)))).filter((l) => l.length);
	if (!radios.length) return;
	// Two of yours, then one close to them, so it starts familiar and stays that way.
	const mine = new Set(own.map((s) => s.video_id));
	const near = blend(radios, 20, (s) => welcome(s) && !mine.has(s.video_id));
	const songs: SongItem[] = [];
	for (let i = 0, n = 0; i < own.length || n < near.length; ) {
		songs.push(...own.slice(i, i + 2));
		i += 2;
		if (n < near.length) songs.push(near[n++]);
	}
	const full = { ...mix, songs: songs.slice(0, 50) };
	keepMoment(full);
	show(full);
}

export const MOOD_WORDS = ['Chill', 'Workout', 'Party', 'Focus', 'Sleep', 'Romance', 'Sad', 'Feel good', 'Driving'] as const;

/** The playlist maker: artists you pick and/or a mood, shaped by your taste. */
export async function makePlaylist(opts: { artists: TopArtist[]; mood?: string; length: number; newOnly?: boolean }): Promise<SongItem[]> {
	const p = await profile();
	const lists: SongItem[][] = [];
	for (const a of opts.artists) if (a.id) lists.push(await radio('artist', a.id));
	if (opts.mood) {
		// A mood with your taste in it: search the mood with your top artists' names, then radio on the hits.
		const top = (opts.artists.length ? opts.artists : p.artists.slice(0, 2)).map((a) => a.name);
		const hits = await api.search(`${opts.mood} ${top.join(' ')}`, false).catch(() => [] as SongItem[]);
		const plain = await api.search(`${opts.mood} songs`, false).catch(() => [] as SongItem[]);
		for (const h of [...hits.slice(0, 2), ...plain.slice(0, 1)]) lists.push(await radio('song', h.video_id));
	}
	if (!lists.length) for (const t of pick(p.recent.slice(0, 10), 3)) lists.push(await radio('song', t.song.video_id));
	const liked = new Map(p.artists.map((a, i) => [a.name.toLowerCase(), p.artists.length - i]));
	const keep = (s: SongItem) => welcome(s) && (!opts.newOnly || !p.heard.has(s.video_id));
	// Blend, then nudge artists you already love a little higher without letting them take over.
	const blended = blend(lists, opts.length * 2, keep);
	return blended
		.map((s, i) => ({ s, w: i - 3 * Math.min(3, (liked.get(firstArtist(s.artists)) ?? 0) / 10) }))
		.sort((a, b) => a.w - b.w)
		.slice(0, opts.length)
		.map((x) => x.s);
}

/** Save a made list as one of your playlists. Answers its id. */
export async function savePlaylist(title: string, songs: SongItem[]): Promise<string> {
	const id = await api.createPlaylist(title);
	const pid = id.startsWith('VL') ? id.slice(2) : id;
	for (const s of songs) {
		try {
			await api.addToPlaylist(pid, s.video_id, false);
		} catch {
			/* one song refused (unavailable) shouldn't sink the playlist */
		}
	}
	return id;
}
