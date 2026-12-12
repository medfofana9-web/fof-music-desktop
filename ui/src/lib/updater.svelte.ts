// Independent distribution. Never install an upstream build over this fork.
import { openExternal, getSettings } from './api';
import { toast } from './player.svelte';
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
	if(!build || updateState.checking) return;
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
	} finally { clearTimeout(timeout);updateState.checking=false; }
}
export async function checkForUpdatesQuiet() {
	try { if(build && (await getSettings()).update_banner!=='false') await checkRelease(); } catch { /* offline */ }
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
export async function installUpdate() { openDownloadPage(); }
