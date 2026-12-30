// State the iPhone shell's pieces share: the drawer, and which panel the player shows over the
// artwork. Phone-only; nothing on the Mac reads it.
import { page } from '$app/state';

export const phone = $state({
	/** The slide-out drawer with the Mac sidebar's contents. */
	drawer: false,
	/** Scrolling down: the tabs fold and the player sits between them (TabBar, MiniBar). */
	compact: false,
	/** A page inside a tab (Library ▸ Songs): its own way back, and its name for the header. */
	back: null as null | (() => void),
	title: '',
	/** What covers the artwork in Now Playing, or null for the artwork itself. */
	panel: null as null | 'lyrics' | 'queue' | 'artist' | 'comments' | 'artist-library'
});

/** The four tabs. Personal library is the fourth: it is the one place that is only FOF's (the
 *  user's own cloud songs, audiobooks, Quran and prayers) and the music the phone keeps offline,
 *  so it earns a thumb's reach. Stats is a look-back, a drawer row is enough for it. */
export const TAB_ROOTS = ['/', '/foryou', '/library', '/search'] as const;

/** Top-level pages: the header shows the drawer button, and a left-edge swipe opens the drawer.
 *  Everything else is a pushed page: a back button, and the edge swipe goes back. */
/** The webview can open the app at /index.html (or with a trailing slash); that is Home. */
export const normal = (path: string) => (path === '/index.html' || path === '' ? '/' : path.length > 1 ? path.replace(/\/$/, '') : path);

export const isRootPath = (path: string) =>
	(TAB_ROOTS as readonly string[]).includes(normal(path)) || normal(path) === '/stats' || normal(path) === '/personal';

export const isRoot = () => isRootPath(page.url.pathname);

/** The tab a path belongs to, for the tab bar's highlight. Pushed pages keep the tab they came from. */
let lastTab = '/'; // plain, not $state: written while the tab bar derives from it
export function activeTab(path: string): string {
	path = normal(path);
	const hit = (TAB_ROOTS as readonly string[]).find((r) =>
		r === '/' ? path === '/' : path === r || path.startsWith(r + '/')
	);
	if (hit) lastTab = hit;
	return hit ?? lastTab;
}

/** Back one page, or home when there is nothing to go back to (a cold start on a deep link). */
export function goBack() {
	if (history.length > 1) history.back();
	else location.assign('/');
}

/** Short, precise haptics where the platform has them (Android, some webviews); a no-op on iOS
 *  Safari, whose webview gets real haptics from the native side later. */
export function tick(ms = 8) {
	try {
		navigator.vibrate?.(ms);
	} catch {
		/* not supported */
	}
}
