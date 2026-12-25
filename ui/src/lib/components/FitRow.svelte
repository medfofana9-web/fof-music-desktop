<script lang="ts">
	// The player's "Fits African Gold · Add": the best of your playlists for the song playing. The row
	// opens the picker, with the other fits in it. Nothing at all when no playlist really fits.
	import { untrack } from 'svelte';
	import { slide } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import type { SongItem } from '$lib/api';
	import { openAddToPlaylist, playback, ui } from '$lib/player.svelte';
	import { reducedMotion } from '$lib/platform.svelte';
	import { addToFit, bestFits, fits, type Fit } from '$lib/fit.svelte';
	import DesignedCover from './DesignedCover.svelte';

	let { song, class: cls = '' }: { song: SongItem; class?: string } = $props();

	let list = $state.raw<Fit[]>([]);
	/** The song `list` is about. While the next one is worked out the row holds its place, unusable. */
	let about = $state('');
	let added = $state(false);
	const top = $derived(list[0]);
	const ready = $derived(about === song.video_id);

	$effect(() => {
		void fits.turn;
		const s = song;
		let alive = true;
		const fresh = untrack(() => about) !== s.video_id;
		// Slow or offline: rather nothing than the last song's answer.
		const late = fresh ? setTimeout(() => (list = []), 2500) : undefined;
		bestFits(s).then((l) => {
			clearTimeout(late);
			if (!alive || (added && !fresh)) return;
			added = false;
			list = l;
			about = s.video_id;
			// The next song's answer is ready before it starts, so the row changes with the title.
			const next = playback.queue.items[playback.queue.currentIndex + 1];
			if (next) void bestFits(next);
		});
		return () => {
			alive = false;
			clearTimeout(late);
		};
	});

	async function add() {
		if (!top || !ready || added || ui.addPending) return;
		const id = song.video_id;
		added = true;
		if (!(await addToFit(top, song)) && song.video_id === id) added = false;
	}
</script>

{#if top}
	<div class={cls} transition:slide={{ duration: reducedMotion() ? 0 : 260, easing: cubicOut }}>
		<div class="row flex items-center gap-2.5 rounded-[14px] p-1.5 pr-2" data-np-keep>
			<button
				type="button"
				class="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left transition-opacity active:opacity-70 {ready ? '' : 'opacity-50'}"
				disabled={!ready}
				onclick={() => openAddToPlaylist(song)}
			>
				<DesignedCover title={top.playlist.title} art={top.playlist.thumbnail} class="size-[38px] shrink-0 rounded-[8px]" />
				<span class="min-w-0 flex-1">
					<span class="block truncate text-[14.5px] leading-tight font-semibold tracking-[-0.01em]">{added ? 'Added to' : 'Fits'} {top.playlist.title}</span>
					<span class="mt-px block truncate text-[12.5px] leading-tight text-foreground/60">{top.why}{list.length > 1 ? ` · ${list.length - 1} more` : ''}</span>
				</span>
			</button>
			<button
				type="button"
				class="h-[30px] shrink-0 cursor-pointer rounded-full px-3.5 text-[13.5px] font-semibold transition-[background-color,color,transform,opacity] active:scale-95 {added
					? 'bg-foreground/10 text-foreground/65'
					: 'bg-foreground text-background'} {ready ? '' : 'opacity-50'}"
				disabled={!ready || added}
				onclick={add}
				aria-label="Add to {top.playlist.title}">{added ? 'Added' : 'Add'}</button
			>
		</div>
	</div>
{/if}

<style>
	.row {
		background: color-mix(in oklab, var(--foreground) 10%, transparent);
	}
</style>
