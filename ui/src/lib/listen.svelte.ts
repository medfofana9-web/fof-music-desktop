// Listen: the same flow on the Mac and the iPhone. Records a few seconds, asks Shazam (listen.rs),
// then finds the song on YouTube Music so it can be played, liked or turned into the artist's radio.
// Every find is kept on this device, newest first.
import * as api from './api';
import { playSong, playback, startRadio, toast } from './player.svelte';

export type Find = {
	title: string;
	artist: string;
	album?: string;
	cover?: string;
	at: number;
	song?: api.SongItem;
};

const KEY = 'fof:listen:v1';
function load(): Find[] {
	try {
		return JSON.parse(localStorage.getItem(KEY) ?? '[]');
	} catch {
		return [];
	}
}
function save() {
	try {
		localStorage.setItem(KEY, JSON.stringify(listen.history.slice(0, 50)));
	} catch {
		/* storage full or unavailable */
	}
}

export const listen = $state({
	phase: 'idle' as 'idle' | 'listening' | 'found' | 'none' | 'error',
	found: null as Find | null,
	error: '',
	history: load() as Find[]
});

let resumeAfter = false;

export async function startListening() {
	if (listen.phase === 'listening') return;
	listen.phase = 'listening';
	listen.found = null;
	listen.error = '';
	// What the room is playing, not what FOF is: pause ours while listening.
	resumeAfter = !!playback.now && !playback.paused;
	if (resumeAfter) await api.togglePause().catch(() => {});
	try {
		const m = await api.listenIdentify();
		if (listen.phase !== 'listening') return; // cancelled
		if (!m) {
			listen.phase = 'none';
			restore();
			return;
		}
		const find: Find = { title: m.title, artist: m.artist, album: m.album, cover: m.cover, at: Date.now() };
		listen.found = find;
		listen.phase = 'found';
		listen.history = [find, ...listen.history.filter((h) => !(h.title === find.title && h.artist === find.artist))];
		save();
		find.song = await match(find);
		if (find.song) {
			listen.found = { ...find };
			listen.history = listen.history.map((h) => (h.at === find.at ? { ...find } : h));
			save();
		}
	} catch (e) {
		if (listen.phase !== 'listening') return;
		listen.phase = 'error';
		listen.error = String(e).replace(/^Error:\s*/, '');
		restore();
	}
}

export function cancelListening() {
	if (listen.phase === 'listening') api.listenCancel().catch(() => {});
	listen.phase = 'idle';
	restore();
}

export function closeListen() {
	if (listen.phase === 'listening') return cancelListening();
	listen.phase = 'idle';
}

function restore() {
	if (resumeAfter) api.togglePause().catch(() => {});
	resumeAfter = false;
}

/** The YouTube Music version of a find: the top song result for "title artist". */
async function match(f: Find): Promise<api.SongItem | undefined> {
	try {
		const hits = await api.search(`${f.title} ${f.artist}`);
		const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
		return hits.find((h) => norm(h.title).includes(norm(f.title).slice(0, 12))) ?? hits[0];
	} catch {
		return undefined;
	}
}

async function songOf(f: Find) {
	const s = f.song ?? (await match(f));
	if (!s) toast.error("Couldn't find that song on YouTube Music.");
	return s;
}

export async function playFind(f: Find) {
	const s = await songOf(f);
	if (!s) return;
	resumeAfter = false;
	listen.phase = 'idle';
	playSong(s);
}

export async function likeFind(f: Find) {
	const s = await songOf(f);
	if (!s) return;
	await api.rate(s.video_id, 'like').then(() => toast('Added to your songs')).catch((e) => toast.error(String(e)));
}

export async function radioFind(f: Find) {
	const s = await songOf(f);
	resumeAfter = false;
	listen.phase = 'idle';
	if (s?.artist_id) startRadio('artist', s.artist_id, s.artists);
	else if (s) startRadio('song', s.video_id, s.title);
}

export function forgetFind(f: Find) {
	listen.history = listen.history.filter((h) => h.at !== f.at);
	save();
}
