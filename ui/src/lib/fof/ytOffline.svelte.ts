// iPhone only: YouTube Music songs kept on the device, LiMusic for Android's "Keep library downloaded"
// (LibraryDownloader.kt). Rust (src-tauri/src/yt_offline.rs) owns the files, the index and the
// download queue, and `resolve` plays a kept song from its file before any network. This side owns
// what only the UI can read: the account's library lists.
//
// The rules, as Android has them:
//   - The library is Liked songs, every playlist in the library (not Episodes for later, not On
//     Repeat) and every saved album. With the switch on, each becomes a kept collection.
//   - A pass reads the lists at most once a day (or right away when the switch is turned on), one
//     request a second, a bounded continuation walk per list. Albums never change, so a kept album is not read
//     again. A pass cut short (no connection, a refusal) tries again at the next launch.
//   - New additions download too: a like, a song added to a kept playlist, an album saved.
//   - Only an explicit Remove download action may remove files; automatic recovery is additive.
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import * as api from '$lib/api';
import type { SongItem } from '$lib/api';
import { isUnreachable } from '$lib/neterr';
import { auth } from '$lib/player.svelte';
import { offlineLikedKey, offlineCollectionKey } from '$lib/library-recovery';

export type YtStatus = 'queued' | 'done' | 'failed';
export type YtTrack = {
	videoId: string;
	title: string;
	artists: string;
	album: string;
	duration: string;
	thumbnail: string;
	status: YtStatus;
	bytes: number;
	art: string;
	error: string;
	manual: boolean;
};
export type YtCollection = {
	id: string;
	kind: 'liked' | 'playlist' | 'album';
	title: string;
	subtitle: string;
	thumbnail: string;
	auto: boolean;
	done: number;
	total: number;
	failed: number;
	/** The collection's videoIds in order (pages are rebuilt from these when offline). */
	tracks: string[];
};
export type YtPrefs = { keepLibrary: boolean; wifiOnly: boolean; capBytes: number };
type YtState = { prefs: YtPrefs; tracks: YtTrack[]; collections: YtCollection[]; bytes: number; active: string[]; waiting: '' | 'wifi' | 'offline' | 'storage' };
type Meta = { videoId: string; title: string; artists: string; album: string; duration: string; thumbnail: string };

export const yt = $state({
	ready: false,
	prefs: { keepLibrary: false, wifiOnly: true, capBytes: 0 } as YtPrefs,
	tracks: [] as YtTrack[],
	collections: [] as YtCollection[],
	bytes: 0,
	active: [] as string[],
	waiting: '' as YtState['waiting'],
	/** videoId → true for every song that plays without a connection. */
	done: {} as Record<string, true>,
	progress: {} as Record<string, { done: number; total: number }>,
	/** A library pass is reading the lists. */
	syncing: false,
	/** Collection ids being read for their own Download button. */
	fetching: {} as Record<string, true>
});

export const isDownloaded = (videoId: string | undefined | null) => !!videoId && !!yt.done[videoId];
// Device files remain device-local. A liked collection is account membership, not a file list.
const currentAccount = () => {
	const a = auth.account;
	if (!a?.signedIn || a.selectionRequired) return null;
	// One Google email can own several channels; it does not prove which one liked the song.
	return a.channelId ? 'channel:' + a.channelId : a.handle ? 'handle:' + a.handle : null;
};
const currentLikedKey = () => offlineLikedKey(currentAccount());
export const visibleCollections = () => yt.collections.filter(c => c.kind !== 'liked' || c.id === currentLikedKey());
/** The kept collection behind a playlist or album page (an album's page id is its MPRE browseId). */
export const collectionOf = (id: string | undefined | null) => {
	if (!id) return undefined;
	const key = offlineCollectionKey(albumIds()[id] ?? id, currentAccount());
	return key ? yt.collections.find((c) => c.id === key) : undefined;
};

/** One key per list: `VL` dropped (Rust's `set_album_saved` takes the bare id too). */
export const listKey = (id: string) => (id.startsWith('VL') ? id.slice(2) : id);
const isVideoId = (id: string) => /^[A-Za-z0-9_-]{11}$/.test(id);
const meta = (s: SongItem): Meta => ({
	videoId: s.video_id,
	title: s.title ?? '',
	artists: s.artists ?? '',
	album: s.album ?? '',
	duration: s.duration ?? '',
	thumbnail: s.thumbnail ?? ''
});
const songs = (items: SongItem[]) => items.filter((s) => isVideoId(s.video_id)).map(meta);

export async function refreshYt() {
	try {
		const s = await invoke<YtState>('yt_offline_state');
		yt.prefs = s.prefs;
		yt.tracks = s.tracks;
		yt.collections = s.collections;
		yt.bytes = s.bytes;
		yt.active = s.active;
		yt.waiting = s.waiting;
		const done: Record<string, true> = {};
		for (const t of s.tracks) if (t.status === 'done') done[t.videoId] = true;
		yt.done = done;
	} catch {
		/* not on this platform */
	} finally {
		yt.ready = true;
	}
}

let timer: ReturnType<typeof setTimeout> | null = null;
function soon() {
	if (timer) return;
	timer = setTimeout(() => {
		timer = null;
		void refreshYt();
	}, 400);
}

export async function setYtPrefs(p: Partial<YtPrefs>) {
	Object.assign(yt.prefs, p);
	yt.prefs = await invoke<YtPrefs>('yt_offline_set_prefs', { prefs: p }).catch(() => yt.prefs);
	if (p.keepLibrary) void syncLibrary(true);
	soon();
}

/** A song's own Download. */
export async function downloadSongs(items: SongItem[]) {
	const tracks = songs(items);
	if (!tracks.length) return 0;
	const n = await invoke<number>('yt_offline_download', { tracks });
	soon();
	return n;
}

export async function removeSongs(ids: string[]) {
	await invoke('yt_offline_remove', { ids });
	for (const id of ids) delete yt.done[id];
	soon();
}

export async function retryFailed(ids: string[] = []) {
	await invoke('yt_offline_retry', { ids });
	soon();
}

const gap = () => new Promise((r) => setTimeout(r, 1000));

/** A generation check also catches switching away and back while a request is pending. */
function accountGuard() {
	const epoch=auth.epoch;
	const account=currentAccount();
	return ()=>auth.epoch===epoch && account===currentAccount();
}
/** Every song of a playlist, with bounded token-cycle detection. `null` on an incomplete
 * crawl or an account change; never mark a truncated crawl as complete. */
async function readPlaylist(id: string, valid=accountGuard()): Promise<{ page: api.PlaylistPage; items: SongItem[] } | null> {
	try {
		if (!valid()) return null;
		const page = await api.getPlaylist(id);
		if (!valid() || page.items.some(s=>!isVideoId(s.video_id))) return null;
		const items = [...page.items];
		let token = page.continuation;
		const seen = new Set<string>();
		while (token) {
			if (seen.has(token) || seen.size >= 1000) return null;
			seen.add(token);
			await gap();
			if (!valid()) return null;
			const more = await api.getPlaylistMore(token,items.length);
			if (!valid() || more.items.some(s=>!isVideoId(s.video_id))) return null;
			items.push(...more.items);
			token = more.continuation;
		}
		return { page, items };
	} catch {
		return null;
	}
}

type Head = { id: string; kind: YtCollection['kind']; title: string; subtitle?: string; thumbnail?: string; auto: boolean };
async function keep(h: Head, items: SongItem[]) {
	const id = offlineCollectionKey(h.id, currentAccount());
	if (!id) throw Error('Account not verified');
	const collection = { id, kind: h.kind, title: h.title, subtitle: h.subtitle ?? '', thumbnail: h.thumbnail ?? '', tracks: [], auto: h.auto, added: 0 };
	await invoke('yt_offline_keep', { collection, tracks: songs(items) });
}

/** A playlist's or album's own Download button (or its long-press "Download"). */
export async function downloadList(item: { id: string; kind: 'playlist' | 'album'; title: string; subtitle?: string; thumbnail?: string }) {
	const valid=accountGuard();
	yt.fetching[item.id] = true;
	try {
		if (item.kind === 'album') {
			const a = await api.getAlbum(item.id);
			if(!valid())throw Error('Account changed');
			noteAlbum(item.id, a.playlistId);
			await keep({ id: a.playlistId ?? item.id, kind: 'album', title: a.title ?? item.title, subtitle: a.artist ?? item.subtitle, thumbnail: a.thumbnail ?? item.thumbnail, auto: false }, a.items);
		} else {
			const r = await readPlaylist(item.id,valid);
			if (!r) throw new Error('read');
			const liked = listKey(item.id) === 'LM';
			if (!valid()) throw Error('Account changed');
			await keep({ id: item.id, kind: liked ? 'liked' : 'playlist', title: liked ? 'Downloaded likes' : r.page.title ?? item.title, subtitle: r.page.subtitle ?? item.subtitle, thumbnail: r.page.thumbnail ?? item.thumbnail, auto: false }, r.items);
		}
	} finally {
		delete yt.fetching[item.id];
		soon();
	}
}

export async function removeList(id: string) {
	const key=offlineCollectionKey(id, currentAccount());
	if (!key) throw Error('Account not verified');
	await invoke('yt_offline_drop', { id: key });
	soon();
}

/** Where a kept collection's tile opens. */
export function hrefOf(c: YtCollection) {
	if (c.kind === 'liked') return c.id === currentLikedKey() ? '/playlist/' + api.LIKED_MUSIC_ID : '/fof/downloads/songs';
	if (c.kind === 'album') {
		const browse = Object.entries(albumIds()).find(([, pid]) => pid === c.id)?.[0];
		if (browse) return `/album/${encodeURIComponent(browse)}`;
	}
	return `/playlist/${encodeURIComponent(c.id.includes(':') ? c.id : 'VL' + c.id)}`;
}

const LAST = 'fof.yt.librarySyncedAt';
// Album browseId (MPRE…) → its audio playlist (OLAK…), which is the album's key here: a save sends
// the playlist id, the library lists the browseId, and only the album page knows both.
const ALBUMS = 'fof.yt.albumIds';
const albumIds = (): Record<string, string> => {
	try {
		return JSON.parse(localStorage.getItem(ALBUMS) || '{}');
	} catch {
		return {};
	}
};
function noteAlbum(browseId: string, playlistId: string | undefined) {
	if (!playlistId) return;
	const m = albumIds();
	m[browseId] = playlistId;
	localStorage.setItem(ALBUMS, JSON.stringify(m));
}
const DAY = 24 * 3600 * 1000;

/** The library pass. `force`: the switch was just turned on, so no waiting for tomorrow. */
export async function syncLibrary(force = false) {
	if (yt.syncing) return;
	const account = currentAccount();
	if (!account || !offlineLikedKey(account)) return;
	const key = `${LAST}:${account}:recovery-v3`;
	const epoch = auth.epoch;
	const sameAccount = () => auth.epoch === epoch && account === currentAccount();
	const last = Number(localStorage.getItem(key) || 0);
	if (!force && Date.now() - last < DAY) return;
	yt.syncing = true;
	let complete = true;
	const seen: string[] = [];
	try {
		const liked = await readPlaylist(api.LIKED_MUSIC_ID,sameAccount);
		if (!sameAccount()) return;
		if (liked) {
			await keep({ id: 'LM', kind: 'liked', title: 'Downloaded likes', thumbnail: liked.items[0]?.thumbnail, auto: true }, liked.items);
			seen.push('LM');
			// Requeue previous failures once per completed repair; keep all existing files.
			if (!sameAccount()) return;
			if (liked.items.length) await retryFailed(liked.items.map(s => s.video_id));
		} else complete = false;
		if (!yt.prefs.keepLibrary) {
			if (complete && sameAccount()) localStorage.setItem(key, String(Date.now()));
			return;
		}
		await gap();
		const lists = await api.getLibrary().catch(() => null);
		if (!lists) complete = false;
		for (const p of lists ?? []) {
			const key = listKey(p.id);
			if (p.kind !== 'playlist' || key === 'LM' || key === 'SE' || p.id === api.ON_REPEAT_ID || seen.includes(key)) continue;
			if (!yt.prefs.keepLibrary || !sameAccount()) return;
			await gap();
			const r = await readPlaylist(p.id,sameAccount);
			if (!sameAccount()) return;
			if (!r) {
				complete = false;
				continue;
			}
			await keep({ id: p.id, kind: 'playlist', title: p.title, subtitle: p.subtitle, thumbnail: p.thumbnail, auto: true }, r.items);
			seen.push(key);
		}
		const albums = await api.getLibraryAlbums().catch(() => null);
		if (!albums) complete = false;
		for (const a of albums ?? []) {
			if (!yt.prefs.keepLibrary || !sameAccount()) return;
			// An album's songs never change: one already kept is not read again.
			const pid = albumIds()[a.id];
			const kept = yt.collections.find((c) => c.id === (pid ?? a.id));
			if (kept && kept.total) {
				seen.push(kept.id);
				continue;
			}
			await gap();
			try {
				const page = await api.getAlbum(a.id);
				if (!sameAccount()) return;
				noteAlbum(a.id, page.playlistId);
				const id = page.playlistId ?? a.id;
				await keep({ id, kind: 'album', title: page.title ?? a.title, subtitle: page.artist ?? a.subtitle, thumbnail: page.thumbnail ?? a.thumbnail, auto: true }, page.items);
				seen.push(listKey(id));
			} catch {
				complete = false;
			}
		}
		// Recovery is additive. Only an explicit Remove Download action may delete files.
		if (complete && sameAccount()) localStorage.setItem(key, String(Date.now()));
	} finally {
		yt.syncing = false;
		soon();
		// An account switch may have happened during the old crawl; the new one was not read.
		if (currentAccount() && (auth.epoch !== epoch || currentAccount() !== account)) setTimeout(() => void syncLibrary(), 1500);
	}
}

let started = false;
/** Once, on the phone. */
export function startYtOffline() {
	if (started) return;
	started = true;
	void refreshYt().then(() => syncLibrary());
	// Startup can precede account hydration; retry the additive pass after auth and reconnect.
	void api.onAuthChanged(() => { setTimeout(() => void syncLibrary(), 1500); });
	window.addEventListener('online', () => void syncLibrary());
	void listen('yt-offline-changed', soon).catch(() => {});
	void listen<{ videoId: string; done: number; total: number }>('yt-offline-progress', (e) => {
		const { videoId, done, total } = e.payload;
		if (done >= total) delete yt.progress[videoId];
		else yt.progress[videoId] = { done, total };
	}).catch(() => {});
	// New additions download too, into the collection that holds them.
	api.libraryHooks.added = (listId, song) => {
		if (!isVideoId(song.video_id)) return;
		const key = listKey(listId);
		if (key === 'LM') {
			if (!currentLikedKey()) return;
			// Keep atomically prepends the new song and retains all prior scoped membership.
			// The old, unscoped LM remains untouched, and downloaded files are reused by videoId.
			void keep({ id: 'LM', kind: 'liked', title: 'Downloaded likes', auto: true }, [song])
				.then(() => retryFailed([song.video_id])).then(soon).catch(() => {});
		} else {
			void invoke('yt_offline_added', { id: key, tracks: songs([song]) }).then(soon).catch(() => {});
		}
	};
	api.libraryHooks.generation = () => auth.epoch;
	api.libraryHooks.saved = (playlistId) => {
		if (!yt.prefs.keepLibrary || !auth.account?.signedIn) return;
		const valid=accountGuard();
		// Saved from an album page or a card: read it as a playlist, which is what an album's
		// audio playlist (OLAK…) is to YouTube Music.
		setTimeout(() => {
			if(!valid())return;
			void readPlaylist(playlistId,valid).then((r) => {
				if (!r || !valid()) return;
				const album = playlistId.startsWith('OLAK');
				return keep({ id: playlistId, kind: album ? 'album' : 'playlist', title: r.page.title ?? '', subtitle: r.page.subtitle, thumbnail: r.page.thumbnail, auto: true }, r.items).then(soon);
			});
		}, 500);
	};
	// The once-a-day pass, for an app that stays open for days.
	setInterval(() => void syncLibrary(), 3600 * 1000);
}

export const fmtGB = (n: number) => (n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n >= 1e6 ? Math.round(n / 1e6) + ' MB' : n > 0 ? Math.max(1, Math.round(n / 1e3)) + ' KB' : '0 MB');

// --- Offline: pages rebuilt from what is on this iPhone -------------------------------------------

/** A downloaded row as the app's song shape (local artwork first, so covers show with no network). */
export const offlineSong = (t: YtTrack): SongItem => ({
	video_id: t.videoId,
	title: t.title || 'Song',
	artists: t.artists,
	album: t.album || undefined,
	duration: t.duration || undefined,
	thumbnail: t.art || t.thumbnail || undefined
});

/** Every downloaded song, newest first. */
export const offlineSongs = (): SongItem[] =>
	yt.tracks.filter((t) => t.status === 'done').map(offlineSong);

/** A kept playlist/album/Liked songs, as the downloaded part of it, in its own order. */
export function offlineCollection(id: string | undefined | null): { c: YtCollection; songs: SongItem[] } | null {
	const c = collectionOf(id);
	if (!c) return null;
	const byId = new Map(yt.tracks.filter((t) => t.status === 'done').map((t) => [t.videoId, t]));
	const songs = (c.tracks ?? []).flatMap((v) => {
		const t = byId.get(v);
		return t ? [offlineSong(t)] : [];
	});
	return { c, songs };
}

/** True when an error from a YouTube call is the network being gone (airplane mode, no signal):
 *  the same test ErrorState uses to say "No connection". */
export const isNetworkError = (e: unknown) => !!e && (isUnreachable(String(e)) || /offline|internet connection appears/i.test(String(e)));
