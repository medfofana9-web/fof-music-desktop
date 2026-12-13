// Which layout the shared `ui/` renders: the Mac window, or the iPhone shell (docs/IOS.md).
//
// The iOS build injects `window.__FOF_PLATFORM__ = "ios"` before the page loads. In a browser, a
// touch-first device whose short side is under 600 CSS px counts as a phone too, so the phone
// layouts can be worked on with a dev server and device emulation. Decided once at startup and on
// resize/rotation; the Mac never matches (no coarse pointer, and its window minWidth is 900).
import { browser } from '$app/environment';

declare global {
	interface Window {
		__FOF_PLATFORM__?: string;
	}
}

const ios = browser && window.__FOF_PLATFORM__ === 'ios';

function phoneNow(): boolean {
	if (!browser) return false;
	if (ios) return true;
	const touch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
	return touch && Math.min(window.innerWidth, window.innerHeight) < 600;
}

const landscapeNow = () => browser && window.innerWidth > window.innerHeight;

export const platform = $state({
	/** The iPhone layout: tab bar, drawer, mini player, full-screen Now Playing. */
	isPhone: phoneNow(),
	/** Phone held sideways. Meaningless on the Mac. */
	landscape: landscapeNow(),
	/** Running inside the Tauri iOS webview (not just a narrow touch browser). */
	ios
});

/** Read reactively in components (`isPhone()` in markup re-runs when it changes). */
export const isPhone = () => platform.isPhone;

function mark() {
	const root = document.documentElement;
	root.toggleAttribute('data-phone', platform.isPhone);
	root.toggleAttribute('data-landscape', platform.isPhone && platform.landscape);
	// An app, not a page: no pinch zoom or double-tap zoom on the phone.
	const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
	if (meta && platform.isPhone && !meta.content.includes('user-scalable'))
		meta.content += ', maximum-scale=1, user-scalable=no';
}

if (browser) {
	mark();
	// Only native iOS: release expensive compositing layers before WebKit suspends the page.
	// The desktop layout and playback state are untouched.
	if (ios) {
		const markVisibility = () =>
			document.documentElement.toggleAttribute('data-fof-ios-hidden', document.hidden);
		markVisibility();
		document.addEventListener('visibilitychange', markVisibility);
		window.addEventListener('pageshow', markVisibility);
	}
	const update = () => {
		const phone = phoneNow();
		const landscape = landscapeNow();
		if (phone !== platform.isPhone) platform.isPhone = phone;
		if (landscape !== platform.landscape) platform.landscape = landscape;
		mark();
	};
	window.addEventListener('resize', update, { passive: true });
	window.addEventListener('orientationchange', update, { passive: true });
	// The on-screen keyboard shrinks the visual viewport, not the layout one. While it is up the
	// phone hides the tab bar and mini player, which would otherwise ride up on top of it.
	const vv = window.visualViewport;
	if (vv) {
		const kb = () =>
			document.documentElement.toggleAttribute(
				'data-keyboard',
				platform.isPhone && window.innerHeight - vv.height > 120
			);
		vv.addEventListener('resize', kb, { passive: true });
	}
}

/** The user asked the OS for less motion. */
export const reducedMotion = () =>
	browser && matchMedia('(prefers-reduced-motion: reduce)').matches;
