<script lang="ts">
	// The Quran in English: Maulana Wahiduddin Khan's translation read by Sean Barrett, published free
	// by Goodword Books. One recording per surah, introduction to closing.
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { PlayIcon } from '@hugeicons/core-free-icons';
	import { playback } from '$lib/player.svelte';
	import FofPage from '$lib/components/phone/fof/FofPage.svelte';
	import Row from '$lib/components/phone/fof/Row.svelte';
	import { BARRETT, barrettEpisodes } from '$lib/fof/quran';
	import { minutes, urlId } from '$lib/fof/media';
	import { playSpoken, spotOf, latest } from '$lib/fof/spoken.svelte';

	const eps = barrettEpisodes();
	const last = $derived(latest('quran:') && eps.findIndex((e) => urlId(e.url) === latest('quran:')?.id));
	const play = (i: number) => void playSpoken(eps, i, 'quran', BARRETT.title);
	const progress = (url: string) => {
		const s = spotOf(urlId(url) ?? '');
		return s && s.d ? s.t / s.d : 0;
	};
</script>

<FofPage title={BARRETT.title} eyebrow="Read by {BARRETT.name}" subtitle={BARRETT.about} wash="150 35% 30%">
	<button type="button" class="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary text-[16px] font-semibold text-primary-foreground active:opacity-85" onclick={() => play(typeof last === 'number' && last >= 0 ? last : 0)}>
		<HugeiconsIcon icon={PlayIcon} class="size-5" />
		{typeof last === 'number' && last >= 0 ? 'Continue · ' + eps[last].title : 'Play from the beginning'}
	</button>
	<div class="-mx-2 mt-4">
		{#each eps as e, i (e.url)}
			<Row index={i >= 1 && i <= 114 ? i : ''} title={e.title} subtitle={minutes(e.duration)} progress={progress(e.url)} active={playback.now?.videoId === urlId(e.url)} onclick={() => play(i)} />
		{/each}
	</div>
</FofPage>
