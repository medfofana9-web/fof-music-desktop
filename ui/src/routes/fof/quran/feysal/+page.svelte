<script lang="ts">
	// Imam Feysal Mohammed's recitations as Tarteel Network published them on YouTube, in the web
	// app's three albums. They play through the app's YouTube engine, tagged as spoken word.
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { PlayIcon } from '@hugeicons/core-free-icons';
	import { playback } from '$lib/player.svelte';
	import FofPage from '$lib/components/phone/fof/FofPage.svelte';
	import Row from '$lib/components/phone/fof/Row.svelte';
	import Seg from '$lib/components/phone/fof/Seg.svelte';
	import { FEYSAL, FEYSAL_ALBUMS, feysalAlbum } from '$lib/fof/quran';
	import { clock, minutes } from '$lib/fof/media';
	import { playSpokenVideos } from '$lib/fof/spoken.svelte';

	let k = $state('complete');
	const album = $derived(FEYSAL_ALBUMS.find((a) => a.k === k) ?? FEYSAL_ALBUMS[0]);
	const tracks = $derived(feysalAlbum(k));
	const total = $derived(tracks.reduce((a, t) => a + t.duration, 0));
	function play(i: number) {
		const rows = tracks.map((t) => ({ video_id: t.vid, title: t.title, artists: FEYSAL, album: t.album, duration: clock(t.duration), thumbnail: t.art }));
		void playSpokenVideos(rows, i, 'feysal', `${FEYSAL} · ${album.title}`);
	}
</script>

<FofPage title={FEYSAL} eyebrow="Reciter" subtitle="{album.title} · {tracks.length} surahs · {minutes(total)}" wash="35 55% 35%">
	<div class="mt-5 flex items-center gap-3">
		<button type="button" class="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-primary text-[16px] font-semibold text-primary-foreground active:opacity-85" onclick={() => play(0)}>
			<HugeiconsIcon icon={PlayIcon} class="size-5" /> Play
		</button>
	</div>
	<div class="mt-5"><Seg options={FEYSAL_ALBUMS.map((a) => [a.k, a.tab] as [string, string])} bind:value={k} /></div>
	<div class="-mx-2 mt-3">
		{#each tracks as t, i (t.vid)}
			<Row title={t.title} subtitle={minutes(t.duration)} art={t.art} active={playback.now?.videoId === t.vid} onclick={() => play(i)} />
		{/each}
	</div>
	<p class="mt-6 px-1 text-[13px] text-muted-foreground">As published by Tarteel Network. Streams from YouTube; not saved for offline.</p>
</FofPage>
