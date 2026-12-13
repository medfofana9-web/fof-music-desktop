// coverWash: the soft moving colour behind Now Playing, drawn into a 16x16 canvas that CSS
// stretches to full screen. Bilinear stretching of 16 pixels is the blur, so there is no CSS filter
// and the layer costs ~1 KB instead of the ~40 MB a full-screen blur(70px) held on a 3x phone —
// enough, with a second copy during the cover cross-fade, for iOS to end the web page: the black
// screen with the music still playing. A displayed canvas may draw a cross-origin cover; it is
// never read back, so it is never tainted for anything that matters.

const SIZE = 16;

export function coverWash(canvas: HTMLCanvasElement, src: string | undefined) {
	canvas.width = SIZE;
	canvas.height = SIZE;
	let token = 0;
	function draw(url: string | undefined) {
		const mine = ++token;
		if (!url) return;
		const img = new Image();
		img.crossOrigin = 'anonymous';
		img.onerror = () => {
			if (img.crossOrigin && mine === token) {
				img.crossOrigin = null; // some hosts send no CORS headers; drawing still works
				img.src = url;
			}
		};
		img.onload = () => {
			if (mine !== token) return;
			const ctx = canvas.getContext('2d');
			if (!ctx) return;
			ctx.imageSmoothingEnabled = true;
			ctx.imageSmoothingQuality = 'high';
			ctx.globalCompositeOperation = 'source-over';
			// Two steps down (cover -> 4 px -> 16 px) melts the picture into colour, like a deep blur.
			ctx.clearRect(0, 0, SIZE, SIZE);
			ctx.drawImage(img, 0, 0, 4, 4);
			ctx.drawImage(canvas, 0, 0, 4, 4, 0, 0, SIZE, SIZE);
			ctx.drawImage(img, 0, 0, SIZE, SIZE);
			ctx.globalAlpha = 0.6;
			ctx.drawImage(canvas, 0, 0, 4, 4, 0, 0, SIZE, SIZE);
			// A touch more colour, as the old saturate(1.6) gave, without reading any pixels back.
			ctx.globalAlpha = 0.35;
			ctx.globalCompositeOperation = 'saturation';
			ctx.fillStyle = 'hsl(0 100% 50%)';
			ctx.fillRect(0, 0, SIZE, SIZE);
			ctx.globalAlpha = 1;
			ctx.globalCompositeOperation = 'source-over';
		};
		img.src = url;
	}
	draw(src);
	return {
		update: draw,
		destroy() {
			token++;
		}
	};
}
