// One arrival for every page, on the Mac and the iPhone alike: the new page's root fades in with
// a few pixels of lift (`.page-in` in layout.css). Applied to the element rather than through a
// wrapper, so no page's height chain or sticky header changes.
export function pageArrive(main: HTMLElement) {
	requestAnimationFrame(() => {
		const el = main.firstElementChild as HTMLElement | null;
		if (!el) return;
		el.classList.remove('page-in');
		void el.offsetWidth;
		el.classList.add('page-in');
		el.addEventListener('animationend', () => el.classList.remove('page-in'), { once: true });
	});
}
