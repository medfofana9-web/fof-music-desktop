// iPhone: new screens arrive without a new IPA (src-tauri/src/ui_ota.rs downloads them).
// This side confirms the copy in use drew fine, and switches to a waiting one when the app comes
// back to the front with nothing playing, so it never interrupts a song.
import { invoke } from '@tauri-apps/api/core';
import { playback } from './player.svelte';

export function startUiOta() {
	setTimeout(() => void invoke('fof_ui_ok').catch(() => {}), 8000);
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
