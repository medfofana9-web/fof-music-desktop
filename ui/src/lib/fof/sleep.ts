// Sleep: the web app's rain sounds (sounds/sounds.json, same files, served from the web app's own
// site), a timer that pauses playback, and the previous iPhone app's sleep recordings, read-only.
import { invoke } from '@tauri-apps/api/core';
import type { Spoken } from './media.ts';

const BASE = 'https://medfofana9-web.github.io/cadence/';
export type Sound = { id: string; title: string; file: string; duration: number; credit: string; tint: [string, string] };
export const SOUNDS: Sound[] = [
	{ id: 'soft-rain', title: 'Soft rain', file: 'sounds/soft-rain.m4a', duration: 542, credit: 'Calm rain, Wikimedia Commons, CC BY-SA 4.0', tint: ['#1b2b3b', '#2b4660'] },
	{ id: 'rain-roof', title: 'Rain on roof', file: 'sounds/rain-roof.m4a', duration: 481, credit: 'Regen op een pannendak, Beeld en Geluid, CC BY-SA 3.0', tint: ['#232a31', '#3a4652'] },
	{ id: 'rain-drips', title: 'Rain and drips', file: 'sounds/rain-drips.m4a', duration: 197, credit: 'Regen met druipwater, Beeld en Geluid, CC BY-SA 3.0', tint: ['#18292a', '#2a4644'] },
	{ id: 'thunder', title: 'Distant thunder', file: 'sounds/thunder.m4a', duration: 987, credit: 'Thunderstorm after hot summer day, Wikimedia Commons, public domain', tint: ['#221f30', '#3b3554'] }
];
export const soundItem = (s: Sound): Spoken => ({ url: BASE + s.file, title: s.title, artist: 'Sleep', album: 'Sleep sounds', duration: s.duration, kind: 'sleep', ref: 'sleep:' + s.id });

export type Night = { id: string; info: { start?: number; end?: number; title?: string; sound?: string; activity?: unknown; clips?: unknown[] }; clips: string[] };
/** Nights the previous iPhone app recorded (Documents/sleep). Empty off the phone. */
export const nights = () => invoke<Night[]>('fof_sleep_nights').catch(() => [] as Night[]);
