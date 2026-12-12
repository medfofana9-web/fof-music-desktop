// Spoken word in the music queue. Quran recitations, lectures, podcast episodes and sleep sounds are
// plain https files; each becomes a queue row whose id carries its address (`FOFURL:<base64url>`,
// resolved natively by src-tauri/src/fof.rs), so it plays through the same player, lock screen and
// queue as music. A queue started from here is tagged `FOFSPOKEN:<kind>`, and the native autoplay
// never appends music to it. Pure: no Svelte, no Tauri, so the self-check can run it under Node.
import type { SongItem } from '../api.ts';

export const URL_PREFIX = 'FOFURL:';
export const SPOKEN_SOURCE = 'FOFSPOKEN:';
const MAX_URL = 2048;

export type SpokenKind = 'quran' | 'hadith' | 'lecture' | 'podcast' | 'book' | 'sleep';

/** One playable spoken-word item, as the screens describe it. */
export type Spoken = {
	url: string;
	title: string;
	artist: string;
	album?: string;
	art?: string;
	/** Seconds, when known. */
	duration?: number;
	kind: SpokenKind;
	/** Where it came from inside its feature: `quran:<reciter>:<surah>`, `pod:<show>`… */
	ref?: string;
};

function b64url(s: string): string {
	const bytes = new TextEncoder().encode(s);
	let bin = '';
	for (const b of bytes) bin += String.fromCharCode(b);
	return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64url(s: string): string | null {
	try {
		const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
		return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
	} catch {
		return null;
	}
}

/** Only addresses the native side will play: https, a host name, no credentials, bounded. */
export function playableUrl(url: string): boolean {
	if (!url || url.length > MAX_URL || /\s/.test(url)) return false;
	try {
		const u = new URL(url);
		const host = u.hostname.toLowerCase();
		return (
			u.protocol === 'https:' &&
			host.includes('.') &&
			!/^[\d.]+$/.test(host) &&
			!host.startsWith('[') &&
			host !== 'localhost' &&
			!u.username &&
			!u.password
		);
	} catch {
		return false;
	}
}

/** `http:` feeds and catalogs mostly serve the same file over https. */
export const https = (url: string) => url.replace(/^http:\/\//i, 'https://');

export function urlId(url: string): string | null {
	url = https(url.trim());
	return playableUrl(url) ? URL_PREFIX + b64url(url) : null;
}
export function idUrl(id: string): string | null {
	if (!id.startsWith(URL_PREFIX)) return null;
	const u = unb64url(id.slice(URL_PREFIX.length));
	return u && playableUrl(u) ? u : null;
}
export const isSpokenId = (id: string | undefined | null) => !!id && id.startsWith(URL_PREFIX);

export function clock(secs: number | undefined): string | undefined {
	if (!secs || !Number.isFinite(secs) || secs <= 0) return undefined;
	const s = Math.round(secs);
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	const r = String(s % 60).padStart(2, '0');
	return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

/** "1 hr 12 min", "38 min", for subtitles. */
export function minutes(secs: number | undefined): string {
	if (!secs || secs < 60) return secs ? '1 min' : '';
	const m = Math.round(secs / 60);
	return m >= 60 ? `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
}

/** The queue row for one item, or null when its address is not one we can play. */
export function spokenSong(s: Spoken): SongItem | null {
	const id = urlId(s.url);
	if (!id) return null;
	return {
		video_id: id,
		title: s.title,
		artists: s.artist,
		album: s.album,
		duration: clock(s.duration),
		thumbnail: s.art
	};
}

/** Resume a saved place only when it is worth it: past the opening, short of the end. */
export function resumeAt(saved: { t: number; d: number } | undefined): number {
	if (!saved || !Number.isFinite(saved.t) || saved.t < 15) return 0;
	if (saved.d > 0 && saved.t > saved.d - 20) return 0;
	return Math.floor(saved.t);
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A quiet cover for items that have none (Quran surahs, hadith collections): a dark field, a thin
 *  eight-point star and the title. SVG, so it costs a few hundred bytes in the queue. */
export function cover(title: string, arabic = '', tint: [string, string] = ['#1d1416', '#d9b98a']): string {
	const [bg, fg] = tint;
	const svg =
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300">` +
		`<defs><radialGradient id="g" cx="50%" cy="38%" r="75%"><stop offset="0" stop-color="${fg}" stop-opacity=".16"/><stop offset="1" stop-color="${fg}" stop-opacity="0"/></radialGradient></defs>` +
		`<rect width="300" height="300" fill="${bg}"/><rect width="300" height="300" fill="url(#g)"/>` +
		`<g fill="none" stroke="${fg}" stroke-opacity=".38" stroke-width="1.2"><rect x="102" y="76" width="96" height="96"/><rect x="102" y="76" width="96" height="96" transform="rotate(45 150 124)"/></g>` +
		(arabic
			? `<text x="150" y="134" text-anchor="middle" font-size="34" fill="${fg}" font-family="Geeza Pro,Noto Naskh Arabic,serif">${esc(arabic)}</text>`
			: '') +
		`<text x="150" y="236" text-anchor="middle" font-size="19" font-weight="600" fill="${fg}" font-family="-apple-system,system-ui,sans-serif">${esc(title)}</text>` +
		`</svg>`;
	return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}
