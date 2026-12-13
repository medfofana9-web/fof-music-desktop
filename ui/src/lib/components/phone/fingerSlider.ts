// fingerSlider: Apple Music's way of moving a slider on the phone.
//
// A native <input type=range> in WKWebView only moves when the finger lands on its thumb, and the
// phone's scrubber hides a 2 px thumb, so most touches did nothing. This action takes the touch
// anywhere on the (tall) bar and moves the value by as far as the finger travels, from wherever it
// was: no jump on touch-down, nothing missed. The input underneath stays for its looks and for
// VoiceOver; it gets no touches of its own.

export type FingerSliderOpts = {
	min: number;
	max: number;
	value: () => number;
	onMove: (v: number) => void;
	onEnd: (v: number) => void;
};

export function fingerSlider(node: HTMLElement, opts: FingerSliderOpts) {
	let o = opts;
	let start: { x: number; v: number; w: number } | null = null;
	let last = 0;

	const valueAt = (x: number) => {
		if (!start) return last;
		const span = o.max - o.min;
		const v = start.v + ((x - start.x) / Math.max(1, start.w)) * span;
		return Math.min(o.max, Math.max(o.min, v));
	};

	function down(e: TouchEvent) {
		if (e.touches.length !== 1 || !(o.max > o.min)) return;
		e.preventDefault();
		const track = node.querySelector('input') ?? node;
		start = { x: e.touches[0].clientX, v: o.value(), w: track.getBoundingClientRect().width };
		last = start.v;
		node.dataset.active = '';
	}
	function move(e: TouchEvent) {
		if (!start) return;
		e.preventDefault();
		last = valueAt(e.touches[0].clientX);
		o.onMove(last);
	}
	function up() {
		if (!start) return;
		start = null;
		delete node.dataset.active;
		o.onEnd(last);
	}

	node.addEventListener('touchstart', down, { passive: false });
	node.addEventListener('touchmove', move, { passive: false });
	node.addEventListener('touchend', up);
	node.addEventListener('touchcancel', up);
	return {
		update(next: FingerSliderOpts) {
			o = next;
		},
		destroy() {
			node.removeEventListener('touchstart', down);
			node.removeEventListener('touchmove', move);
			node.removeEventListener('touchend', up);
			node.removeEventListener('touchcancel', up);
		}
	};
}
