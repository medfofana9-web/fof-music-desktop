// New screens arrive without a new app (src-tauri/src/ui_ota.rs downloads them), on iPhone and Mac.
// This side confirms the copy in use drew fine, and switches to a waiting one when the app comes
// back to the front with nothing playing, so it never interrupts a song. The Mac switches at launch.
import { invoke } from '@tauri-apps/api/core';
import { playback } from './player.svelte';
import { platform } from './platform.svelte';

export function startUiOta() {
	// Confirm as soon as the page is really on screen. This used to wait eight seconds, and closing the
	// app before that twice in a row made it throw a perfectly good update away for good (Dec 24 2026).
	let tries = 0;
	const confirm = () => {
		const drawn = (document.querySelector<HTMLElement>('[data-app-main]')?.innerText.trim().length ?? 0) > 10;
		if (drawn) void invoke('fof_ui_ok').catch(() => {});
		else if (++tries < 60) setTimeout(confirm, 500);
	};
	setTimeout(confirm, 700);
	if (!platform.isPhone) return;
	document.addEventListener('visibilitychange', async () => {
		if (document.visibilityState !== 'visible') return;
		if (playback.now && !playback.paused) return;
		try {
			if ((await invoke<boolean>('fof_ui_pending')) && (await invoke<boolean>('fof_ui_apply')))
				location.reload();
		} catch {
			/* older native core: nothing to do */
		}
	});
}
