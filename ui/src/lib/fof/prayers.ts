// Prayer times and reminders, ported from the FOF web app (lib/prayers.js): the same calculation
// (solar coordinates and hour angles, https://praytimes.org/docs/calculation), the same defaults
// (Indianapolis, ISNA 15°/15°, standard Asr) and the same storage key, so settings carry over.
export const NAMES = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'] as const;
export type PrayerName = (typeof NAMES)[number];
export type PrayerPrefs = {
	lat: number;
	lon: number;
	/** Minutes before the prayer to remind. */
	early: number;
	hanafi: boolean;
	/** Muslim World League angles (18°/17°) instead of ISNA (15°/15°). */
	mwl: boolean;
	enabled: boolean;
	selected: string[];
};
export const DEFAULTS: PrayerPrefs = { lat: 39.7684, lon: -86.1581, early: 0, hanafi: false, mwl: false, enabled: false, selected: [...NAMES] };
export const KEY = 'fof.prayers.v1';
const rad = Math.PI / 180;
const minute = 60000;

export function preferences(): PrayerPrefs {
	try {
		return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
	} catch {
		return { ...DEFAULTS };
	}
}
export function savePreferences(p: PrayerPrefs): boolean {
	try {
		localStorage.setItem(KEY, JSON.stringify(p));
		return true;
	} catch {
		return false;
	}
}

/** The five times for the solar day nearest local noon of `date` (epoch ms, or null when the sun
 *  never reaches the angle, far north in summer). */
export function times(date: Date | number, p: PrayerPrefs = DEFAULTS): { name: PrayerName; at: number | null }[] {
	const local = new Date(date);
	local.setHours(12, 0, 0, 0);
	const transit = (Math.round(+local / 86400000 - 0.5 + p.lon / 360) + 0.5 - p.lon / 360) * 86400000;
	return NAMES.map((name, i) => {
		let at = transit;
		for (let pass = 0; pass < 3; pass++) {
			const days = at / 86400000 - 10957.5;
			const anomaly = (357.529 + 0.98560028 * days) * rad;
			const mean = (280.459 + 0.98564736 * days) * rad;
			const longitude = mean + rad * (1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly));
			const tilt = (23.439 - 0.00000036 * days) * rad;
			const diff = mean - Math.atan2(Math.cos(tilt) * Math.sin(longitude), Math.cos(longitude));
			const noon = transit - (Math.atan2(Math.sin(diff), Math.cos(diff)) / rad) * 4 * minute;
			if (i === 1) {
				at = noon + minute;
				continue;
			}
			const dec = Math.asin(Math.sin(tilt) * Math.sin(longitude));
			const lat = p.lat * rad;
			const altitude =
				i === 2
					? Math.atan(1 / ((p.hanafi ? 2 : 1) + Math.tan(Math.abs(lat - dec))))
					: rad * (i === 3 ? -0.833 : p.mwl ? (i === 0 ? -18 : -17) : -15);
			const angle = Math.acos((Math.sin(altitude) - Math.sin(lat) * Math.sin(dec)) / (Math.cos(lat) * Math.cos(dec)));
			at = noon + ((i === 0 ? -1 : 1) * angle) / rad * 4 * minute;
		}
		return { name, at: Number.isFinite(at) ? Math.ceil(at / minute) * minute : null };
	});
}

export const clock = (at: number) => new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

export type Alert = { id: string; at: number; title: string; body: string };
/** Every reminder for the next `days` days, as the web app scheduled them. */
export function alerts(p: PrayerPrefs, now = Date.now(), days = 31): Alert[] {
	if (!p.enabled) return [];
	const list: Alert[] = [];
	const day = new Date(now);
	day.setHours(12, 0, 0, 0);
	for (let i = 0; i < days; i++, day.setDate(day.getDate() + 1)) {
		for (const { name, at } of times(day, p)) {
			if (!at) continue;
			const when = at - p.early * minute;
			if (when > now && p.selected.includes(name))
				list.push({
					id: `prayer-${name}-${new Date(at).toISOString().slice(0, 10)}`,
					at: when,
					title: p.early ? `${name} in ${p.early} minutes` : `Time for ${name}`,
					body: `${name} · ${clock(at)}`
				});
		}
	}
	return list;
}

/** The next prayer from `now`, looking into tomorrow when today's are done. */
export function next(p: PrayerPrefs, now = Date.now()) {
	const tomorrow = new Date(now);
	tomorrow.setDate(tomorrow.getDate() + 1);
	return [...times(now, p), ...times(tomorrow, p)].find((t) => t.at && t.at > now) ?? null;
}

export const isIndianapolis = (p: PrayerPrefs) => p.lat === DEFAULTS.lat && p.lon === DEFAULTS.lon;
