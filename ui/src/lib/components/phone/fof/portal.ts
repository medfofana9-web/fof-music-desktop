// Phone pages live inside the shell's scroller, under the mini player and tab bar. Full-screen
// layers (Drive mode, action sheets) attach this to sit above all of it, on <body>.
export function portal(node: HTMLElement) {
	document.body.appendChild(node);
	return () => node.remove();
}
