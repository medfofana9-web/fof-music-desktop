// The text side of problem reports (report.ts), kept apart so report-text.check.ts can run it in Node.

/** Links lose their query and fragment (where tokens live); emails and long tokens are blanked. */
export const clean = (s: unknown) =>
	String(s ?? '')
		.replace(/(https?:\/\/[^\s?#'"]+)[?#][^\s'"]*/g, '$1')
		.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '<email>')
		.replace(/\b(ey[\w-]{20,}\.[\w-]+\.[\w-]+|[A-Za-z0-9_-]{40,})\b/g, '<token>')
		.replace(/\b(?:FOFURL|FOF|LOCAL):[^\s'"]+/g, '<song>')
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
