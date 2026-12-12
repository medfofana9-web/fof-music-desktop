// Offline copies of your own cloud songs (never YouTube streams). The files live in the app's own
// storage (src-tauri/src/fof_offline.rs); `fof::resolve` plays a valid copy before the network. The
// previous iPhone app's downloads are adopted where they are and are never deleted from here.
//
// Three different things, kept apart in every screen:
//   Remove download     deletes this device's copy only. The song stays in your library and cloud.
//   Remove from library hides the song from your library on every device. The upload is kept.
//   Delete upload       removes the song and its uploaded file from your cloud storage for good.
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { data, library } from '$lib/fof.svelte';
import { networkKind } from './native';
import { local, save } from './kv';

export type OfflineItem = { track: string; owner: string; bytes: number; legacy: boolean; title: string; artist: string };
type OfflineState = { items: OfflineItem[]; bytes: number; legacyBytes: number };

const PREFS = 'fof.offline.v1';
export const offlinePrefs = $state(local(PREFS, { auto: false, wifiOnly: true }));
export function setOfflinePrefs(p: Partial<typeof offlinePrefs>) {
	Object.assign(offlinePrefs, p);
	save(PREFS, { auto: offlinePrefs.auto, wifiOnly: offlinePrefs.wifiOnly });
	if (offlinePrefs.auto) queueLiked();
	void pump();
}

export const offline = $state({
	ready: false,
	items: [] as OfflineItem[],
	bytes: 0,
	legacyBytes: 0,
	/** Waiting their turn, in order. */
	queue: [] as string[],
	/** Queued by the "songs you like" setting rather than by hand: these wait for Wi-Fi. */
	auto: [] as string[],
	active: '' as string,
	progress: {} as Record<string, { done: number; total: number }>,
	failed: {} as Record<string, string>,
	waitingForWifi: false
});

/** Is there a playable copy of this track on the device (ours, or the previous app's)? */
export function isOffline(track: string) {
	return offline.items.some((i) => i.track === track && (i.legacy || i.owner === library.owner));
}
export const offlineItem = (track: string) => offline.items.find((i) => i.track === track && (i.legacy || i.owner === library.owner));

export async function refreshOffline() {
	try {
		const s = await invoke<OfflineState>('fof_offline_list');
		offline.items = s.items;
		offline.bytes = s.bytes;
		offline.legacyBytes = s.legacyBytes;
	} catch {
		/* the desktop build has no offline store yet */
	} finally {
		offline.ready = true;
	}
}

export function download(track: string, auto = false) {
	if (!library.owner || isOffline(track) || offline.active === track || offline.queue.includes(track)) return;
	delete offline.failed[track];
	offline.queue = [...offline.queue, track];
	if (auto) offline.auto = [...offline.auto, track];
	void pump();
}
export const retry = (track: string) => download(track);
export function cancel(track: string) {
	offline.queue = offline.queue.filter((t) => t !== track);
	offline.auto = offline.auto.filter((t) => t !== track);
}

let pumping = false;
async function pump() {
	if (pumping) return;
	pumping = true;
	try {
		while (offline.queue.length) {
			const owner = library.owner;
			if (!owner) return;
			// Hand-picked downloads go now; the automatic ones wait for Wi-Fi when asked to. Without a
			// native network check (see native.ts) "unknown" counts as not Wi-Fi: no surprise data use.
			let next = offline.queue.find((t) => !offline.auto.includes(t));
			if (!next && offlinePrefs.wifiOnly) {
				const kind = await networkKind();
				offline.waitingForWifi = kind !== 'wifi';
				if (offline.waitingForWifi) return;
			}
			next ??= offline.queue[0];
			offline.queue = offline.queue.filter((t) => t !== next);
			offline.auto = offline.auto.filter((t) => t !== next);
			offline.active = next;
			offline.progress[next] = { done: 0, total: 0 };
			try {
				const item = await invoke<OfflineItem>('fof_offline_download', { owner, track: next });
				offline.items = [...offline.items.filter((i) => !(i.track === item.track && !i.legacy)), item];
				offline.bytes = offline.items.filter((i) => !i.legacy).reduce((a, i) => a + i.bytes, 0);
			} catch (e) {
				offline.failed[next] = String(e || 'Download failed');
			} finally {
				delete offline.progress[next];
				offline.active = '';
			}
		}
		offline.waitingForWifi = false;
	} finally {
		pumping = false;
	}
}

/** Remove download: this device's copy only. Refused for the previous app's copies. */
export async function removeDownload(track: string) {
	const owner = library.owner;
	await invoke('fof_offline_remove', { owner, track });
	offline.items = offline.items.filter((i) => !(i.track === track && i.owner === owner && !i.legacy));
	offline.bytes = offline.items.filter((i) => !i.legacy).reduce((a, i) => a + i.bytes, 0);
}

function queueLiked() {
	for (const s of data.songs) if (s.liked && !isOffline(s.key)) download(s.key, true);
}

let started = false;
/** Once, on the phone: load what is on the device, follow progress, and keep liked songs offline
 *  when that setting is on. */
export function startOffline() {
	if (started) return;
	started = true;
	void refreshOffline();
	void listen<{ track: string; done: number; total: number }>('fof-offline-progress', (e) => {
		if (offline.active === e.payload.track) offline.progress[e.payload.track] = { done: e.payload.done, total: e.payload.total };
	}).catch(() => {});
	$effect.root(() => {
		$effect(() => {
			// Re-run when the library or the setting changes.
			void data.songs.length;
			if (offlinePrefs.auto && offline.ready) queueLiked();
		});
	});
	// Every few minutes, try the automatic queue again (Wi-Fi may have come back).
	setInterval(() => {
		if (offline.queue.length) void pump();
	}, 120000);
}

export const fmtBytes = (n: number) =>
	n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n >= 1e6 ? Math.round(n / 1e6) + ' MB' : n >= 1e3 ? Math.round(n / 1e3) + ' KB' : n + ' B';
