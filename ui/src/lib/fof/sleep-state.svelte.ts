// The sleep timer: pauses whatever is playing when it runs out. Lives outside the page so it keeps
// counting while you browse; the web app's timer did the same. (A timer that must survive the app
// being suspended needs the native player's own timer; until then iOS keeps the app alive while
// audio plays, which is when this matters.)
import { playback } from '$lib/player.svelte';
import { togglePause } from '$lib/api';

export const sleepTimer = $state({ until: 0, minutes: 0 });
let t: ReturnType<typeof setTimeout> | undefined;
export function setSleepTimer(minutes: number) {
	clearTimeout(t);
	sleepTimer.minutes = minutes;
	sleepTimer.until = minutes ? Date.now() + minutes * 60000 : 0;
	if (minutes)
		t = setTimeout(() => {
			sleepTimer.until = 0;
			sleepTimer.minutes = 0;
			if (playback.now && !playback.paused) void togglePause();
		}, minutes * 60000);
}
