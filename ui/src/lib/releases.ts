// Reading an artist page for what is new, on its own so releases.check.ts can run it in Node.
type Card = { kind: string; id: string; title: string; subtitle?: string; thumbnail?: string; explicit?: boolean };
export type Release = {
	item: Card & { kind: 'album' };
	artist: { id: string; name: string };
	type: 'Album' | 'Single';
	year: number;
	/** When this app first saw it; 0 for what was already out the first time it looked. */
	found: number;
};

/** An artist page's releases of this year (and last year's while the year is young), newest first. */
export function releasesOf(sections: readonly { title: string; items: readonly Card[] }[], artist: { id: string; name: string }, year: number): Omit<Release, 'found'>[] {
	const out: Omit<Release, 'found'>[] = [];
	const ids = new Set<string>();
	for (const s of sections)
		for (const c of s.items) {
			if (c.kind !== 'album' || ids.has(c.id)) continue;
			const y = Number(/\b(19|20)\d\d\b/.exec(c.subtitle ?? '')?.[0] ?? 0);
			// Somebody else's record this artist is on, or a release with no year: not theirs to announce.
			if (y < year - 1 || y > year + 1) continue;
			ids.add(c.id);
			out.push({
				item: { ...c, kind: 'album' },
				artist,
				type: /single|\bep\b/i.test(c.subtitle ?? '') || (!/album/i.test(c.subtitle ?? '') && /single/i.test(s.title)) ? 'Single' : 'Album',
				year: y
			});
		}
	return out;
}

/** Add what one artist's page showed. `seen` is what it showed before, or undefined the first time:
 *  then only the newest of this year joins, as what is out now rather than as news. */
export function mergeReleases(list: readonly Release[], got: readonly Omit<Release, 'found'>[], seen: readonly string[] | undefined, now: number, year: number): Release[] {
	const have = new Set(list.map((r) => r.item.id));
	const add: Release[] = [];
	if (!seen) {
		const first = got.filter((r) => r.year >= year && !have.has(r.item.id));
		const album = first.find((r) => r.type === 'Album');
		const single = first.find((r) => r.type === 'Single');
		for (const r of [single, album]) if (r) add.push({ ...r, found: 0 });
	} else for (const r of got) if (!seen.includes(r.item.id) && !have.has(r.item.id)) add.push({ ...r, found: now });
	const WEEKS = 60 * 864e5;
	return [...list, ...add]
		.filter((r) => r.year >= year - 1 && (!r.found || now - r.found < WEEKS))
		.sort((a, b) => b.found - a.found || b.year - a.year)
		.slice(0, 80);
}

/** "New today", "New this week" or nothing. */
export function newness(r: Release, now: number): string {
	if (!r.found) return '';
	const days = Math.floor((new Date(now).setHours(0, 0, 0, 0) - new Date(r.found).setHours(0, 0, 0, 0)) / 864e5);
	return days <= 0 ? 'New today' : days < 7 ? 'New this week' : days < 31 ? 'New this month' : '';
}
