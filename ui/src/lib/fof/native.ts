// What the FOF features need from the iPhone that a webview cannot do by itself. Each call goes to
// a native command when the iOS build provides it, and otherwise says plainly that it is not there:
// nothing here pretends to have scheduled a notification or measured the network.
//
// TODO(native, iOS): implement these Tauri commands in the iOS shell (src-tauri/ios, Swift via
// @_cdecl like FofAudio.swift, or a small Tauri mobile plugin) and register them in lib.rs:
//
//   fof_notify_schedule { items: [{ id, at (epoch ms), title, body }] } -> { scheduled, denied }
//     UNUserNotificationCenter: request .alert/.sound, remove pending ids starting with "prayer-",
//     add a UNCalendarNotificationTrigger per item. iOS keeps at most 64 pending requests, so
//     schedule the soonest 60 (the web app refreshed them on every launch for the same reason).
//   fof_notify_clear { prefix } -> ()
//   fof_network_kind -> "wifi" | "cellular" | "none" | "unknown"   (NWPathMonitor)
//   fof_rain_under { url, volume } / fof_rain_stop -> ()           (an AVAudioPlayer beside the
//     main AVQueuePlayer, as FofSleep.swift `rain` did, so rain can sound under a recitation)
//
// Until then: prayer reminders are saved but not scheduled on the phone, Wi-Fi-only downloads wait
// (manual downloads still run), and rain plays as its own track in the queue.
import { invoke } from '@tauri-apps/api/core';
import type { Alert } from './prayers.ts';

export type Result<T> = { ok: true; value: T } | { ok: false; reason: 'unavailable' | 'denied' | 'failed' };

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<Result<T>> {
	try {
		return { ok: true, value: await invoke<T>(cmd, args) };
	} catch (e) {
		const msg = String(e);
		// Tauri's answer for a command no plugin or handler registered.
		if (/not found|unknown command|not allowed|isn't registered/i.test(msg)) return { ok: false, reason: 'unavailable' };
		return { ok: false, reason: 'failed' };
	}
}

/** Replace every scheduled prayer reminder with `items`. */
export async function schedulePrayerAlerts(items: Alert[]): Promise<Result<{ scheduled: number; last: number | null }>> {
	const soonest = items.slice().sort((a, b) => a.at - b.at).slice(0, 60);
	const r = await call<{ scheduled: number; denied?: boolean }>('fof_notify_schedule', { items: soonest });
	if (!r.ok) return r;
	if (r.value.denied) return { ok: false, reason: 'denied' };
	return { ok: true, value: { scheduled: r.value.scheduled, last: soonest.at(-1)?.at ?? null } };
}
export const clearPrayerAlerts = () => call<void>('fof_notify_clear', { prefix: 'prayer-' });

export type NetworkKind = 'wifi' | 'cellular' | 'none' | 'unknown';
export async function networkKind(): Promise<NetworkKind> {
	const r = await call<NetworkKind>('fof_network_kind');
	if (r.ok) return r.value;
	return typeof navigator !== 'undefined' && navigator.onLine === false ? 'none' : 'unknown';
}
