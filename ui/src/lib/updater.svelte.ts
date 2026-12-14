// Independent distribution. Never install an upstream build over this fork.
import { openExternal, getSettings } from './api';
import { toast, playback } from './player.svelte';
import { platform } from './platform.svelte';
import { imp } from './import.svelte';
export const QUIET_INTERVAL_MS = 6 * 60 * 60 * 1000;
export const updateState = $state({
	available: null as { version: string; rollback: boolean } | null,
	canInstall: false, checking: false, installing: false
});
export function availableMessage(a: { version: string; rollback: boolean }) {
	return 'FOF Music ' + a.version;
}
const build=Number(import.meta.env.VITE_FOF_BUILD || 0);
async function checkRelease() {
	// The iPhone updates its screens itself (ui_ota.rs); these releases are Mac builds.
	if(!build || platform.isPhone || updateState.checking) return;
	updateState.checking=true;
	const abort=new AbortController();
	const timeout=setTimeout(()=>abort.abort(),10000);
	try {
		const r=await fetch('https://api.github.com/repos/medfofana9-web/fof-music-desktop/releases?per_page=10',{signal:abort.signal});
		if(!r.ok) throw Error();
		const releases: {tag_name:string;draft:boolean;assets:{name:string}[]}[]=await r.json();
		const latest=Math.max(0,...releases.filter(r=>!r.draft&&r.assets.some(a=>a.name==='FOF-Music-arm64.dmg'))
			.map(r=>Number(/^fof-mac-(\d+)$/.exec(r.tag_name)?.[1]||0)));
		updateState.available=latest>build?{version:'Preview '+latest,rollback:false}:null;
		updateState.canInstall=!!updateState.available;
	} finally { clearTimeout(timeout);updateState.checking=false; }
}
export async function checkForUpdatesQuiet() {
	try { if(build && (await getSettings()).update_banner!=='false') await checkRelease(); } catch { /* offline */ }
	// Updates arrive on their own: with nothing playing the new build installs and the app restarts
	// into it; mid-song it waits, and the banner offers it instead.
	// Never in the middle of an import: the restart would end it. It installs once the playlists
	// are made (the banner still offers it meanwhile).
	const s = imp.snapshot;
	const importing = !!s && !s.update && !s.auto && (s.phase === 'matching' || s.phase === 'creating' || s.phase === 'review');
	if (updateState.available && !importing && (!playback.now || playback.paused)) await installUpdate(true);
}
export async function recheckForUpdates() { await checkForUpdatesQuiet(); }
export async function checkForUpdatesInteractive() {
	try {
		await checkRelease();
		return {message:updateState.available?availableMessage(updateState.available):'You have the current FOF Music preview.',error:false};
	} catch {return {message:'Could not contact GitHub. Try again later.',error:true};}
}
export function openDownloadPage() {
	openExternal('https://github.com/medfofana9-web/fof-music-desktop/releases')
		.catch(() => toast.error('Could not open FOF Music releases.'));
}
/** Download and install the newest Mac build in place (Tauri updater, signed `latest.json` on the
 *  `fof-mac-latest` release), then restart into it. Falls back to the download page. */
export async function installUpdate(quiet = false) {
	if (updateState.installing) return;
	updateState.installing = true;
	try {
		const { check } = await import('@tauri-apps/plugin-updater');
		const update = await check();
		if (!update) {
			if (!quiet) openDownloadPage();
			return;
		}
		await update.downloadAndInstall();
		const { relaunch } = await import('@tauri-apps/plugin-process');
		await relaunch();
	} catch {
		if (!quiet) openDownloadPage();
	} finally {
		updateState.installing = false;
	}
}
