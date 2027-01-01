// Shared, account-scoped catalogue for Songs and artist library views. Reuse metadata for five
// minutes, and invalidate on successful library writes. A superseded account's results are ignored.
import * as api from './api';
import { readLibraryCatalog } from './library-catalog';
import type { BrowseItem, SongItem } from './api';

export const catalog = $state({
	rows: [] as SongItem[],
	failed: [] as string[],
	loading: false,
	ready: false,
	epoch: -1,
	signedIn: false,
	revision: 0
});
let generation = 0;
let completedAt = 0;
let active: Promise<void> | null = null;

export function invalidateCatalog() {
	completedAt = 0;
	generation++;
	active = null;
	catalog.loading = false;
	catalog.ready = false;
	catalog.revision++;
}

export function loadCatalog(epoch: number, signedIn: boolean, knownLists: BrowseItem[] = [], force = false): Promise<void> {
	if (catalog.epoch !== epoch || catalog.signedIn !== signedIn) {
		invalidateCatalog();
		catalog.epoch = epoch;
		catalog.signedIn = signedIn;
		catalog.rows = [];
		catalog.failed = [];
	}
	if (active) return active;
	if (!force && completedAt && Date.now() - completedAt < 300_000) return Promise.resolve();
	const run = ++generation;
	catalog.loading = true;
	catalog.failed = [];
	const valid = () => generation === run && catalog.epoch === epoch;
	const work = readLibraryCatalog({
		list: api.getLibrary, localLists: api.getLocalPlaylists,
		open: api.getPlaylist, more: (token) => api.getPlaylistMore(token)
	}, signedIn, result => {
		if (!valid()) return;
		catalog.rows = result.rows;
		catalog.failed = result.failed;
	}, valid, knownLists).then(result => {
		if (!valid()) return;
		catalog.rows = result.rows;
		catalog.failed = result.failed;
		catalog.ready = result.failed.length === 0;
		completedAt = Date.now();
	}).finally(() => {
		if (valid()) { catalog.loading = false; active = null; }
	});
	active = work;
	return work;
}
