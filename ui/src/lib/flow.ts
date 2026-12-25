// DJ Flow: putting a playlist in an order that builds, each song close to the next in speed and
// energy. On its own so flow.check.ts can run it in Node.
import { names } from './fit.ts';

type Row = { video_id: string; artists: string };
export type Traits = { bpm: number; sure: number; energy: number };

/** How far apart two speeds are, 0 to 1. Half and double time mix as one: 75 sits on 150. */
export function speedGap(a: number, b: number): number {
	const d = Math.abs(Math.log2(a / b));
	return Math.abs(d - Math.round(d)) * 2;
}

/** Where the evening should be at `x` (0 to 1): easy start, the top at about three quarters, and a
 *  little air at the end. */
export const arc = (x: number) => (x < 0.75 ? 0.2 + 0.8 * Math.sin((x / 0.75) * (Math.PI / 2)) : 1 - 0.35 * ((x - 0.75) / 0.25));

/** The order. `first` stays first (the song that was tapped, or is playing). Songs nobody has
 *  measured yet count as middling and go wherever they are least in the way. */
export function flowOrder<T extends Row>(songs: readonly T[], traits: Readonly<Record<string, Traits | undefined>>, first?: T | null): T[] {
	const left = songs.filter((s) => s !== first);
	const n = songs.length;
	if (n < 3) return first ? [first, ...left] : [...songs];
	const known = songs.map((s) => traits[s.video_id]?.energy).filter((e): e is number => e !== undefined).sort((a, b) => a - b);
	// By rank, so a playlist that is all calm still has its own low and high.
	const level = (s: T) => {
		const e = traits[s.video_id]?.energy;
		if (e === undefined || known.length < 2) return 0.5;
		const at = known.findIndex((k) => k >= e);
		return at / (known.length - 1);
	};
	const speed = (s: T) => {
		const t = traits[s.video_id];
		return t && t.sure >= 0.08 ? t.bpm : null;
	};
	const lead = (s: T) => names(s.artists)[0] ?? s.video_id;
	const info = new Map(songs.map((s, i) => [s, { level: level(s), speed: speed(s), lead: lead(s), i }]));
	const out: T[] = first ? [first] : [];
	const rest = new Set(left);
	// Each place's share of the climb, by rank as well: there are only so many lively songs, and the
	// calm ones must not pile up at the end.
	const steps = songs.map((_, i) => arc(i / (n - 1)));
	const sorted = [...steps].sort((a, b) => a - b);
	const wants = steps.map((v) => sorted.indexOf(v) / (n - 1));
	while (rest.size) {
		const prev = out.at(-1);
		const p = prev && info.get(prev)!;
		const before = out.at(-2) && info.get(out.at(-2)!)!;
		const want = wants[out.length];
		let best: T | null = null;
		let low = Infinity;
		for (const s of rest) {
			const c = info.get(s)!;
			let w = 2.2 * Math.abs(c.level - want) + c.i * 1e-5;
			if (p) {
				w += 1.8 * (p.speed && c.speed ? speedGap(p.speed, c.speed) : 0.35);
				w += 0.6 * Math.abs(c.level - p.level);
				if (c.lead === p.lead) w += 0.9;
				else if (before && c.lead === before.lead) w += 0.25;
			}
			if (w < low) (low = w), (best = s);
		}
		out.push(best!);
		rest.delete(best!);
	}
	return out;
}
