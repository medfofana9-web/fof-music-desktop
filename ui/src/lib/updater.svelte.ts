// Independent distribution. Never install an upstream build over this fork.
import { openExternal } from './api';
import { toast } from './player.svelte';
export const QUIET_INTERVAL_MS = 6 * 60 * 60 * 1000;
export const updateState = $state({
	available: null as { version: string; rollback: boolean } | null,
	canInstall: false, checking: false, installing: false
});
export function availableMessage(a: { version: string; rollback: boolean }) {
	return 'FOF Music ' + a.version;
}
export async function checkForUpdatesQuiet() {}
export async function recheckForUpdates() {}
export async function checkForUpdatesInteractive() {
	openDownloadPage();
	return { message: 'See GitHub for FOF Music releases.', error: false };
}
export function openDownloadPage() {
	openExternal('https://github.com/medfofana9-web/fof-music-desktop/releases')
		.catch(() => toast.error('Could not open FOF Music releases.'));
}
export async function installUpdate() { openDownloadPage(); }
