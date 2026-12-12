// Listening to hadith: the phone's own English voice (Web Speech) reads each hadith and moves on to
// the next, the way the web app's Listen did. The web app's downloaded neural narrator is not part
// of this app; iOS's built-in voices stand in. Music is paused while it reads, so two never overlap.
import { playback } from '$lib/player.svelte';
import { togglePause } from '$lib/api';
import { spoken } from './hadith';

export const reading = $state({ key: '', n: 0, on: false });
let gen = 0;

function voice(): SpeechSynthesisVoice | null {
	const vs = speechSynthesis.getVoices().filter((v) => /^en[-_]/i.test(v.lang));
	const pref = [/Evan.*(Enhanced|Premium)/i, /Nathan.*(Enhanced|Premium)/i, /Aaron/i, /(Enhanced|Premium)/i, /Daniel/i, /Alex/i, /Samantha/i];
	for (const r of pref) {
		const v = vs.find((x) => r.test(x.name));
		if (v) return v;
	}
	return vs[0] ?? null;
}

export const canSpeak = () => typeof speechSynthesis !== 'undefined';

/** Read `list[i]` and the ones after it. `key` names the book, for the screens' highlight. */
export function readFrom(key: string, list: { n: number; en: string }[], i: number) {
	if (!canSpeak() || !list[i]) return;
	if (playback.now && !playback.paused) void togglePause();
	speechSynthesis.cancel();
	const my = ++gen;
	const say = (k: number) => {
		if (my !== gen || !list[k]) return stop();
		reading.key = key;
		reading.n = list[k].n;
		reading.on = true;
		const u = new SpeechSynthesisUtterance(spoken(list[k].en));
		const v = voice();
		if (v) u.voice = v;
		u.rate = 0.98;
		u.onend = () => my === gen && setTimeout(() => say(k + 1), 450);
		u.onerror = () => my === gen && stop();
		speechSynthesis.speak(u);
	};
	say(i);
}
export function stop() {
	gen++;
	reading.on = false;
	try {
		speechSynthesis.cancel();
	} catch {
		/* nothing to stop */
	}
}
