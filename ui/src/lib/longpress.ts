// Long-press as right-click, for the iPhone layout. iOS never fires `contextmenu`, and every menu in
// the app opens from one (`ctxHost` in menu.ts: track rows, cards, library rows, the now-playing
// block). So a finger held still on a `[data-ctx]` item for LONG_MS dispatches that same event at
// the finger, and the tap that would follow it is swallowed. One listener for the whole app, the
// desktop never installs it.

const LONG_MS = 430;
/** Further than this and the finger is scrolling, not pressing. */
const SLOP = 9;
/** The "it is about to open" squeeze starts a little before the menu does. */
const FEEDBACK_MS = 140;

export function installLongPress(root: HTMLElement | Document = document): () => void {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let feedback: ReturnType<typeof setTimeout> | undefined;
	let host: HTMLElement | null = null;
	let x = 0;
	let y = 0;
	let fired = false;

	const clear = () => {
		clearTimeout(timer);
		clearTimeout(feedback);
		host?.removeAttribute('data-pressing');
		host = null;
	};

	const onStart = (e: TouchEvent) => {
		clear();
		fired = false;
		if (e.touches.length !== 1) return;
		const target = e.target as Element | null;
		const found = target?.closest?.<HTMLElement>('[data-ctx]');
		// A field keeps iOS's own text menu.
		if (!found || target?.closest('input, textarea, [contenteditable]')) return;
		host = found;
		x = e.touches[0].clientX;
		y = e.touches[0].clientY;
		feedback = setTimeout(() => host?.setAttribute('data-pressing', ''), FEEDBACK_MS);
		timer = setTimeout(() => {
			if (!host || !target) return;
			fired = true;
			host.removeAttribute('data-pressing');
			target.dispatchEvent(
				new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2 })
			);
			host = null;
		}, LONG_MS);
	};
	const onMove = (e: TouchEvent) => {
		if (!host) return;
		const t = e.touches[0];
		if (Math.abs(t.clientX - x) > SLOP || Math.abs(t.clientY - y) > SLOP) clear();
	};
	// The finger lifting after the menu opened would otherwise land as a tap on the row (play it)
	// or on whatever item of the menu is under it.
	const onClick = (e: Event) => {
		if (!fired) return;
		fired = false;
		e.preventDefault();
		e.stopPropagation();
	};
	const onEnd = (e: TouchEvent) => {
		if (fired) e.preventDefault();
		clear();
	};

	const opts = { passive: true, capture: true } as const;
	root.addEventListener('touchstart', onStart as EventListener, opts);
	root.addEventListener('touchmove', onMove as EventListener, opts);
	root.addEventListener('touchend', onEnd as EventListener, { capture: true });
	root.addEventListener('touchcancel', clear, opts);
	root.addEventListener('click', onClick, { capture: true });
	return () => {
		clear();
		root.removeEventListener('touchstart', onStart as EventListener, opts);
		root.removeEventListener('touchmove', onMove as EventListener, opts);
		root.removeEventListener('touchend', onEnd as EventListener, { capture: true });
		root.removeEventListener('touchcancel', clear, opts);
		root.removeEventListener('click', onClick, { capture: true });
	};
}
