<script lang="ts">
	// What a page shows with no connection: the music already on this device. Library, Home and a
	// kept playlist's page fall back to it instead of "No connection", so downloads stay playable in
	// airplane mode. `collection` narrows it to one kept playlist/album (its downloaded songs, in order).
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { PlayIcon, ShuffleIcon, WifiDisconnected01Icon, RefreshIcon } from '@hugeicons/core-free-icons';
	import { goto } from '$app/navigation';
	import { playPlaylist } from '$lib/api';
	import { toast } from '$lib/player.svelte';
	import { yt, offlineSongs, offlineCollection, refreshYt, visibleCollections, hrefOf } from '$lib/fof/ytOffline.svelte';
	import TrackRow from './TrackRow.svelte';
	import { offlineCollectionRows } from '$lib/library-recovery';
	import { thumb } from '$lib/thumb';
	import { onMount } from 'svelte';

	let { collection = null, onRetry }: { collection?: string | null; onRetry?: () => void } = $props();

	onMount(() => {
		if (!yt.ready) void refreshYt();
	});

	const kept = $derived(collection ? offlineCollection(collection) : null);
	const songs = $derived(offlineCollectionRows(!!collection, kept?.songs, collection ? [] : offlineSongs()));
	const lists = $derived(collection ? [] : visibleCollections().filter((c) => c.done > 0));
	const title = $derived(kept ? kept.c.title : 'Downloaded');

	function play(i: number | null, shuffle = false) {
		if (!songs.length) return;
		void playPlaylist(songs, i, undefined, title, shuffle).catch(() => toast.error("This can't be played right now."));
	}
</script>

<div class="px-4 pt-2 pb-8 sm:px-6">
	<div class="mb-4 flex items-center gap-3 rounded-2xl bg-foreground/[0.05] px-4 py-3">
		<HugeiconsIcon icon={WifiDisconnected01Icon} class="size-5 shrink-0 text-muted-foreground" />
		<p class="min-w-0 flex-1 text-[14px] leading-snug text-muted-foreground">
			You're offline. {songs.length ? 'Showing the music on this device.' : collection ? 'No verified downloaded songs for this collection.' : 'Nothing is downloaded yet.'}
		</p>
		{#if onRetry}
			<button class="flex size-9 shrink-0 items-center justify-center rounded-full active:bg-foreground/10" aria-label="Try again" onclick={onRetry}>
				<HugeiconsIcon icon={RefreshIcon} class="size-[18px]" />
			</button>
		{/if}
	</div>

	{#if lists.length}
		<h2 class="mb-3 font-heading text-[20px] font-bold tracking-tight">Playlists and albums</h2>
		<div class="-mx-4 mb-6 flex gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:-mx-6 sm:px-6">
			{#each lists as c (c.id)}
				<a href={hrefOf(c)} class="w-[132px] shrink-0 active:opacity-70">
					<div class="aspect-square overflow-hidden rounded-xl bg-muted">
						{#if c.thumbnail}<img src={thumb(c.thumbnail, 300)} alt="" class="h-full w-full object-cover" />{/if}
					</div>
					<p class="mt-1.5 truncate text-[14px] font-medium">{c.title}</p>
					<p class="truncate text-[12px] text-muted-foreground">{c.done} of {c.total}</p>
				</a>
			{/each}
		</div>
	{/if}

	{#if songs.length}
		<div class="mb-3 flex items-end justify-between gap-3">
			<div>
				<h2 class="font-heading text-[20px] font-bold tracking-tight">{title}</h2>
				<p class="text-[13px] text-muted-foreground">{songs.length.toLocaleString()} songs on this device</p>
			</div>
		</div>
		<div class="mb-4 flex gap-2">
			<button class="flex h-10 flex-1 items-center justify-center gap-2 rounded-full bg-primary text-[15px] font-semibold text-primary-foreground active:scale-[0.98]" onclick={() => play(null)}>
				<HugeiconsIcon icon={PlayIcon} class="size-4" /> Play
			</button>
			<button class="flex h-10 flex-1 items-center justify-center gap-2 rounded-full bg-foreground/[0.08] text-[15px] font-semibold active:scale-[0.98]" onclick={() => play(null, true)}>
				<HugeiconsIcon icon={ShuffleIcon} class="size-4" /> Shuffle
			</button>
		</div>
		<div>
			{#each songs as song, i (song.video_id)}
				<TrackRow {song} index={i} hideRating onplay={() => play(i)} />
			{/each}
		</div>
	{:else if collection}
		<button class="text-[14px] text-primary" onclick={() => goto('/fof/downloads/songs')}>View all songs stored on this device</button>
	{:else}
		<button class="text-[14px] text-primary" onclick={() => goto('/fof/downloads')}>Set up downloads</button>
	{/if}
</div>
