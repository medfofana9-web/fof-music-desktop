<script lang="ts">
	import { onMount } from 'svelte';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { PlayIcon, ShuffleIcon, Add01Icon, Radio01Icon, MusicNoteSquare02Icon } from '@hugeicons/core-free-icons';
	import { playback, local, scanLocal, enqueue, toast } from '$lib/player.svelte';
	import * as api from '$lib/api';
	import { yt, refreshYt, offlineSongs } from '$lib/fof/ytOffline.svelte';
	import { offline, refreshOffline, isOffline } from '$lib/fof/offline.svelte';
	import { data } from '$lib/fof.svelte';
	import { currentDeviceArtist, deviceArtistSongs } from '$lib/device-artist';
	import Row from './fof/Row.svelte';

	let { onRadio }: { onRadio?: () => void } = $props();
	const artist = $derived(currentDeviceArtist(playback.now?.artists ?? '', playback.now?.artistRuns, playback.now?.artistId));
	const cloud = $derived(data.songs.filter(s => s.category === 'Music' && isOffline(s.key)));
	const songs = $derived(deviceArtistSongs(artist, offlineSongs(), local.songs, cloud));
	let checking = $state(true);
	let limit = $state(80);
	let scroller: HTMLElement;
	$effect(() => {
		artist.name;
		artist.id;
		limit = 80;
		if (scroller) scroller.scrollTop = 0;
	});
	onMount(() => {
		// These commands consult local indexes only; opening never starts a remote search.
		void Promise.all([refreshYt(), refreshOffline(), scanLocal()]).finally(() => checking = false);
	});
	function more(node: HTMLElement) {
		const observer = new IntersectionObserver(([e]) => { if (e.isIntersecting) limit += 80; }, { root: scroller, rootMargin: '200px' });
		observer.observe(node);
		return () => observer.disconnect();
	}
	const source = $derived(artist.name + ' • On this iPhone');
	function play(index: number | null, shuffle = false) {
		if (!songs.length) return;
		// Use the existing local-aware playlist playback path; never pass an online result.
		void api.playPlaylist(songs, index, undefined, source, shuffle, undefined, shuffle ? false : undefined)
			.catch(() => toast.error('Playback could not start.'));
	}
</script>

<div bind:this={scroller} data-np-scroll class="absolute inset-0 overflow-y-auto px-5 pt-2 pb-4">
	<div class="flex min-w-0 items-center gap-3">
		<span class="grid size-12 shrink-0 place-items-center rounded-xl bg-white/10 text-white">
			<HugeiconsIcon icon={MusicNoteSquare02Icon} class="size-6" />
		</span>
		<div class="min-w-0 flex-1">
			<h2 class="truncate text-[23px] leading-tight font-semibold tracking-tight">{artist.name || 'Artist songs'}</h2>
			<p class="text-[13px] text-foreground/65" aria-live="polite">On this iPhone · {songs.length.toLocaleString()} {songs.length === 1 ? 'song' : 'songs'}</p>
		</div>
	</div>
	<div class="mt-4 flex items-center gap-2">
		<button type="button" disabled={!songs.length} onclick={() => play(0)} class="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-white text-[15px] font-semibold text-black active:opacity-80 disabled:opacity-35" aria-label="Play artist songs">
			<HugeiconsIcon icon={PlayIcon} class="size-[18px]" /> Play
		</button>
		<button type="button" disabled={!songs.length} onclick={() => play(null, true)} class="np-glass flex h-11 flex-1 items-center justify-center gap-2 rounded-xl text-[15px] font-semibold active:opacity-80 disabled:opacity-35" aria-label="Shuffle artist songs">
			<HugeiconsIcon icon={ShuffleIcon} class="size-[18px]" /> Shuffle
		</button>
		{#if onRadio}
			<button type="button" onclick={onRadio} class="np-glass grid size-11 shrink-0 place-items-center rounded-xl active:opacity-75" aria-label="Artist radio" title="Artist radio">
				<HugeiconsIcon icon={Radio01Icon} class="size-5" />
			</button>
		{/if}
	</div>
	<div class="mt-3 -mx-2">
		{#each songs.slice(0, limit) as song, i (song.video_id)}
			<Row title={song.title} subtitle={[song.album || song.artists, song.duration].filter(Boolean).join(' · ')} art={song.thumbnail} index={i + 1} active={playback.now?.videoId === song.video_id} onclick={() => play(i)}>
				{#snippet trailing()}
					<button type="button" aria-label={'Add ' + song.title + ' to queue'} title="Add to queue" class="grid size-10 place-items-center rounded-full text-foreground/65 active:bg-white/10" onclick={() => void enqueue([song], false, source)}>
						<HugeiconsIcon icon={Add01Icon} class="size-5" />
					</button>
				{/snippet}
			</Row>
		{:else}
			<p class="px-3 pt-5 text-center text-[15px] leading-relaxed text-foreground/65">
				{checking || !yt.ready || !offline.ready || local.loading ? 'Checking music on this iPhone…' : 'No songs by this artist are downloaded on this iPhone.'}
			</p>
		{/each}
		{#if songs.length > limit}<div {@attach more}></div>{/if}
	</div>
</div>
