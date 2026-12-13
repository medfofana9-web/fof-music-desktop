// Device storage for the FOF features: one IndexedDB store, the same shape as the web app's `kv`
// (lib/store.js), so cached Quran text, hadith books and podcast lists survive restarts. Falls back
// to memory where IndexedDB is unavailable (tests, a locked-down webview).
const DB = 'fof-features';
const STORE = 'kv';
let dbp: Promise<IDBDatabase> | null = null;
const mem = new Map<string, unknown>();

function open(): Promise<IDBDatabase> {
	if (dbp) return dbp;
	const p = (dbp = new Promise((resolve, reject) => {
		if (typeof indexedDB === 'undefined') return reject(new Error('no indexedDB'));
		const req = indexedDB.open(DB, 1);
		req.onupgradeneeded = () => req.result.createObjectStore(STORE);
		req.onsuccess = () => {
			const db = req.result;
			db.onclose = () => {
				if (dbp === p) dbp = null;
			};
			resolve(db);
		};
		req.onerror = () => {
			if (dbp === p) dbp = null;
			reject(req.error);
		};
	}));
	return p;
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest | void): Promise<T | undefined> {
	const db = await open();
	return new Promise((resolve, reject) => {
		const t = db.transaction(STORE, mode);
		const r = fn(t.objectStore(STORE));
		t.oncomplete = () => resolve(r ? (r.result as T) : undefined);
		t.onerror = () => reject(t.error);
		t.onabort = () => reject(t.error);
	});
}

export const kv = {
	async get<T>(key: string, fallback: T): Promise<T> {
		try {
			const v = await run<T>('readonly', (s) => s.get(key));
			return v === undefined ? fallback : v;
		} catch {
			return mem.has(key) ? (mem.get(key) as T) : fallback;
		}
	},
	async set(key: string, val: unknown): Promise<void> {
		mem.set(key, val);
		try {
			await run('readwrite', (s) => void s.put(val, key));
		} catch {
			/* memory copy stands in */
		}
	}
};

/** Cached for `days`; a stale copy answers when the network does not. */
export async function cached<T>(key: string, days: number, fn: () => Promise<T>): Promise<T> {
	const c = await kv.get<{ at: number; v: T } | null>(key, null);
	if (c && Date.now() - c.at < days * 864e5) return c.v;
	try {
		const v = await fn();
		if (v) void kv.set(key, { at: Date.now(), v });
		return v;
	} catch (e) {
		if (c) return c.v;
		throw e;
	}
}

/** Small settings and lists: synchronous, in localStorage. */
export function local<T>(key: string, fallback: T): T {
	try {
		const v = localStorage.getItem(key);
		return v == null ? fallback : { ...(fallback as object), ...JSON.parse(v) } as T;
	} catch {
		return fallback;
	}
}
export function localList<T>(key: string): T[] {
	try {
		const v = JSON.parse(localStorage.getItem(key) || '[]');
		return Array.isArray(v) ? v : [];
	} catch {
		return [];
	}
}
export function save(key: string, v: unknown) {
	try {
		localStorage.setItem(key, JSON.stringify(v));
	} catch {
		/* full or unavailable: the setting lasts this session */
	}
}

export const getJson = async <T = unknown>(u: string, init?: RequestInit): Promise<T> => {
	const r = await fetch(u, init);
	if (!r.ok) throw new Error(u.split('/')[2] + ' ' + r.status);
	return r.json() as Promise<T>;
};
