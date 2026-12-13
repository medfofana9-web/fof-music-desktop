<script lang="ts">
	// Sleep: the web app's four rain recordings, looped, with a timer; and the nights the previous
	// iPhone app recorded, listed and playable but never changed.
	import { onMount, onDestroy } from 'svelte';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { PlayIcon, PauseIcon, Timer02Icon, Moon02Icon } from '@hugeicons/core-free-icons';
	import { playback } from '$lib/player.svelte';
	import { setRepeat, togglePause, playPlaylist } from '$lib/api';
	import FofPage from '$lib/components/phone/fof/FofPage.svelte';
	import Section from '$lib/components/phone/fof/Section.svelte';
	import Row from '$lib/components/phone/fof/Row.svelte';
	import { SOUNDS, nights, soundItem, type Night, type Sound } from '$lib/fof/sleep';
	import { sleepTimer, setSleepTimer } from '$lib/fof/sleep-state.svelte';
	import { playSpoken } from '$lib/fof/spoken.svelte';
	import { urlId } from '$lib/fof/media';

	let list = $state<Night[]>([]);
	let now = $state(Date.now());
	let tick: ReturnType<typeof setInterval>;
	onMount(() => {
		void nights().then((n) => (list = n));
		tick = setInterval(() => (now = Date.now()), 1000);
	});
	onDestroy(() => clearInterval(tick));

	const playingSound = $derived(SOUNDS.find((s) => playback.now?.videoId === urlId(soundItem(s).url)));
	async function start(s: Sound) {
		if (playingSound?.id === s.id) return void togglePause();
		await playSpoken([soundItem(s)], 0, 'sleep', 'Sleep');
		void setRepeat('one');
	}
	const left = $derived.by(() => {
		const ms = Math.max(0, sleepTimer.until - now);
		const m = Math.floor(ms / 60000);
		return `${m}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;
	});
	const when = (n: Night) => (n.info.start ? new Date(n.info.start).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }) : n.id);
	const span = (n: Night) =>
		n.info.start && n.info.end
			? `${new Date(n.info.start).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })} to ${new Date(n.info.end).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`
			: '';
	function playNight(n: Night) {
		const rows = n.clips.map((path, i) => ({ video_id: 'LOCAL:' + path, title: `Clip ${i + 1}`, artists: when(n), album: 'Sleep recordings' }));
		if (rows.length) void playPlaylist(rows, 0, 'FOFSPOKEN:sleep', 'Sleep recordings', false, undefined, false);
	}
</script>

<FofPage title="Sleep" subtitle="Rain to fall asleep to. It plays until you stop it or the timer ends." wash="225 45% 30%">
	<div class="mt-6 grid grid-cols-2 gap-3">
		{#each SOUNDS as s (s.id)}
			{@const on = playingSound?.id === s.id}
			<button
				type="button"
				data-tap
				class="relative flex aspect-[1/0.92] flex-col justify-between overflow-hidden rounded-2xl p-4 text-left active:scale-[0.97] {on ? 'ring-2 ring-primary' : ''}"
				style="background:linear-gradient(160deg,{s.tint[1]},{s.tint[0]})"
				onclick={() => start(s)}
			>
				<span class="rain pointer-events-none absolute inset-0 opacity-50" aria-hidden="true"></span>
				<span class="relative flex size-10 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur">
					<HugeiconsIcon icon={on && !playback.paused ? PauseIcon : PlayIcon} class="size-5" />
				</span>
				<span class="relative">
					<span class="block text-[17px] font-semibold text-white">{s.title}</span>
					<span class="block text-[13px] text-white/60">{Math.round(s.duration / 60)} min loop</span>
				</span>
			</button>
		{/each}
	</div>

	<Section title="Sleep timer" icon={Timer02Icon} class="mt-9">
		<div class="flex flex-wrap gap-2">
			{#each [0, 15, 30, 45, 60, 90] as m (m)}
				<button type="button" class="h-10 rounded-full px-4 text-[15px] font-semibold tabular-nums {sleepTimer.minutes === m ? 'bg-primary text-primary-foreground' : 'bg-foreground/[0.08]'}" onclick={() => setSleepTimer(m)}>
					{m ? `${m} min` : 'Off'}
				</button>
			{/each}
		</div>
		{#if sleepTimer.until}<p class="mt-3 text-[15px] text-muted-foreground tabular-nums">Pausing in {left}</p>{/if}
	</Section>

	<Section title="Your nights" icon={Moon02Icon} class="mt-9" sub="Recorded by the previous FOF app on this iPhone. Kept as they are.">
		<div class="-mx-2">
			{#each list as n (n.id)}
				<Row title={when(n)} subtitle={[span(n), `${n.clips.length} clips`].filter(Boolean).join(' · ')} dim={!n.clips.length} onclick={() => playNight(n)} />
			{:else}
				<p class="px-2 text-[15px] text-muted-foreground">No recordings on this iPhone.</p>
			{/each}
		</div>
	</Section>
	<p class="mt-8 text-[12px] leading-relaxed text-muted-foreground">{SOUNDS.map((s) => s.credit).join(' · ')}</p>
</FofPage>

<style>
	.rain {
		background-image: repeating-linear-gradient(105deg, transparent 0 14px, rgba(255, 255, 255, 0.07) 14px 15px);
	}
</style>
