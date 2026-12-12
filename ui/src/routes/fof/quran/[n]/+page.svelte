<script lang="ts">
	// One surah: its names, Play, and every verse in Arabic with Saheeh International's English. The
	// verse being recited lights up (verse-by-verse reciters by the queue, whole-surah reciters by
	// mp3quran.net's timings) and the page follows it. Tap a verse to play from there.
	import { onMount, tick } from 'svelte';
	import { page } from '$app/state';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { PlayIcon, PauseIcon, Bookmark01Icon, Bookmark02Icon } from '@hugeicons/core-free-icons';
	import { playback } from '$lib/player.svelte';
	import { togglePause } from '$lib/api';
	import { Q, loadQuran, currentReciter, nowQuran, playSurah, isSaved, toggleSaved } from '$lib/fof/quran-state.svelte';
	import { text, has, timing, verseAt, arNum, type Ayah } from '$lib/fof/quran';

	const n = $derived(Number(page.params.n) || 1);
	const s = $derived(Q.list?.[n - 1]);
	const r = $derived(currentReciter());
	let ayahs = $state<Ayah[] | null>(null);
	let failed = $state(false);
	let times = $state<[number, number][] | null>(null);

	onMount(() => void loadQuran());
	$effect(() => {
		const k = n;
		ayahs = null;
		failed = false;
		text(k).then((a) => k === n && (ayahs = a)).catch(() => (failed = true));
	});
	$effect(() => {
		const rec = r;
		times = null;
		if (rec.kind === 'surah' && rec.read) timing(rec.read, n).then((t) => (times = t)).catch(() => {});
	});

	const here = $derived(nowQuran());
	const mine = $derived(here?.surah === n);
	const on = $derived.by(() => {
		if (!mine || !here) return 0;
		if (here.verse) return here.verse;
		return times ? verseAt(times, playback.position * 1000) : 0;
	});

	// Follow the verse being recited, unless the reader has scrolled away in the last few seconds.
	let touched = 0;
	$effect(() => {
		const v = on;
		if (!v || Date.now() - touched < 6000) return;
		void tick().then(() => document.getElementById('v' + v)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
	});
	// Opened on a verse (saved verse, verse of the day).
	$effect(() => {
		const v = Number(page.url.searchParams.get('v'));
		if (v && ayahs) void tick().then(() => document.getElementById('v' + v)?.scrollIntoView({ block: 'center' }));
	});

	const recorded = $derived(has(r, n));
	function play(from = 1) {
		if (mine && from === 1 && playback.now) return void togglePause();
		void playSurah(r, n, from);
	}
	const bism = $derived(n !== 1 && n !== 9);
</script>

<svelte:window ontouchmove={() => (touched = Date.now())} />

<div class="relative">
	<div
		class="pointer-events-none absolute inset-x-0 -top-[calc(var(--safe-top)+var(--phone-header-h))] h-[460px]"
		style="background:radial-gradient(110% 75% at 50% 0%, hsl(150 45% 30% / .38), transparent 72%)"
	></div>
	<div class="relative px-4 pt-3 pb-12">
		<header class="text-center">
			<p dir="rtl" lang="ar" class="quran text-[44px] leading-[1.4] text-[#e6d3a3]">{s ? s.name.replace(/^سُورَةُ\s*/, '') : ''}</p>
			<h1 class="mt-1 font-heading text-[28px] leading-tight font-bold tracking-tight">{s?.englishName ?? 'Surah ' + n}</h1>
			<p class="mt-1 text-[15px] text-muted-foreground">
				{s ? `${s.englishNameTranslation} · ${s.numberOfAyahs} verses · ${s.revelationType}` : ''}
			</p>
			<div class="mt-5 flex justify-center">
				<button
					type="button"
					disabled={!recorded}
					class="flex h-12 min-w-[160px] items-center justify-center gap-2 rounded-full bg-primary px-6 text-[16px] font-semibold text-primary-foreground active:opacity-85 disabled:opacity-40"
					onclick={() => play()}
				>
					<HugeiconsIcon icon={mine && !playback.paused ? PauseIcon : PlayIcon} class="size-5" />
					{mine && !playback.paused ? 'Pause' : mine ? 'Resume' : 'Play'}
				</button>
			</div>
			<p class="mt-3 text-[14px] text-muted-foreground">
				{r.name}{r.style ? ' · ' + r.style : ''}
			</p>
			{#if !recorded}
				<p class="mx-auto mt-2 max-w-[300px] text-[14px] text-muted-foreground">{r.name} hasn’t recorded this surah. Pick another reciter to listen.</p>
			{:else if r.kind === 'surah' && !r.follows}
				<p class="mx-auto mt-2 max-w-[300px] text-[14px] text-muted-foreground">{r.name} plays the whole surah, so verses don’t light up as he recites.</p>
			{/if}
		</header>

		{#if bism}
			<p dir="rtl" lang="ar" class="quran mt-8 text-center text-[26px] text-foreground/85">بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</p>
		{/if}

		<div class="mt-6 space-y-1">
			{#if ayahs}
				{#each ayahs as a (a.n)}
					{@const lit = a.n === on}
					{@const kept = isSaved(n, a.n)}
					<div id="v{a.n}" class="relative -mx-2 scroll-mt-24 rounded-2xl px-3 py-5 transition-colors duration-300 {lit ? 'bg-primary/[0.09]' : ''}">
						<button type="button" class="block w-full text-left" onclick={() => recorded && play(a.n)} aria-label="Play from verse {a.n}">
							<p dir="rtl" lang="ar" class="quran text-right text-[26px] leading-[2] {lit ? 'text-foreground' : 'text-foreground/90'}">
								{a.ar}<span class="mr-1 text-[20px] text-[#c9a96a]">﴿{arNum(a.n)}﴾</span>
							</p>
							<p class="mt-2 text-[16px] leading-relaxed {lit ? 'text-foreground' : 'text-foreground/70'}">{a.en}</p>
						</button>
						<div class="mt-2 flex items-center justify-between">
							<span class="text-[13px] font-medium text-muted-foreground tabular-nums">{n}:{a.n}</span>
							<button
								type="button"
								class="-mr-2 flex size-10 items-center justify-center rounded-full active:bg-foreground/10 {kept ? 'text-primary' : 'text-muted-foreground'}"
								aria-label={kept ? 'Remove from saved' : 'Save verse'}
								aria-pressed={kept}
								onclick={() => toggleSaved(n, a.n)}
							>
								<HugeiconsIcon icon={kept ? Bookmark02Icon : Bookmark01Icon} class="size-[19px]" />
							</button>
						</div>
					</div>
				{/each}
			{:else}
				<p class="py-16 text-center text-[15px] text-muted-foreground">{failed ? 'The verses could not load. Check your connection.' : 'Loading…'}</p>
			{/if}
		</div>
	</div>
</div>

<style>
	.quran {
		font-family: 'Geeza Pro', 'Noto Naskh Arabic', 'Amiri', serif;
	}
</style>
