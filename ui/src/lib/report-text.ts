// The text side of problem reports (report.ts), kept apart so report-text.check.ts can run it in Node.

/** Links lose their query and fragment (where tokens live); emails and long tokens are blanked. */
export const clean = (s: unknown) =>
	String(s ?? '')
		.replace(/(https?:\/\/[^\s?#'"]+)[?#][^\s'"]*/g, '$1')
		.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '<email>')
		.replace(/\b(ey[\w-]{20,}\.[\w-]+\.[\w-]+|[A-Za-z0-9_-]{40,})\b/g, '<token>')
		.replace(/\b(?:FOFURL|FOF|LOCAL):[^\s'"]+/g, '<song>')
		// The core's own sentences name the song by its YouTube id, which need not hold a digit.
		.replace(/(playable stream for |would not serve |YouTube Music again \()[\w-]{11}(?![\w-])/g, '$1<song>')
		.slice(0, 1500);

/** The same problem on another song is the same problem: ids and numbers don't count. */
export const signature = (kind: string, message: string) =>
	(kind + ':' + message
		.replace(/\b(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{11}\b/g, '<id>')
		.replace(/\d+/g, '#')).slice(0, 200);

/** Ordinary weather, not a fault: offline, user cancelled, the browser's own noise. */
export const harmless = (message: string, online: boolean) =>
	/ResizeObserver loop|Script error\.?$|AbortError|aborted|cancelled|not allowed from this webview|The play\(\) request was interrupted/i.test(message) ||
	(!online && /fetch|network|load failed|offline|connect/i.test(message));

/** A panic the core catches and carries on from still leaves a crash note. This one is rustypipe
 *  giving up on a bad answer (crates/innertube/src/rustypipe_fallback.rs); if the song then does not
 *  play, that is reported on its own. */
export const handled = (detail: string) => /rustypipe-[\d.]+\/src\/util\/visitor_data\.rs/.test(detail);

/** Reloading a page drops the parts it was still fetching, and WebKit calls that an error. It only
 *  counts when the page is still there a little later. */
export const reloadNoise = (message: string) => /Importing a module script failed|dynamically imported module/i.test(message);
