<script lang="ts">
	// Home's first card: a mix for this part of the day (taste.svelte.ts, refreshMoment). The card
	// opens its songs, the round button plays them.
	import { goto } from '$app/navigation';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { PlayIcon } from '@hugeicons/core-free-icons';
	import { playPlaylist } from '$lib/api';
	import { toast } from '$lib/player.svelte';
	import type { Mix } from '$lib/taste.svelte';
	import DesignedCover from './DesignedCover.svelte';

	let { mix, class: cls = '', cover = '' }: { mix: Mix; class?: string; cover?: string } = $props();

	const play = () => void playPlaylist(mix.songs, null, undefined, mix.title, false).catch(() => toast.error("This can't be played right now."));
</script>

<div class="moment relative {cls}">
	<button type="button" class="press block w-full cursor-pointer text-left" onclick={() => goto('/foryou?mix=moment')}>
		<DesignedCover title={mix.title} art={mix.art} card sub={mix.why} class="w-full {cover}" />
	</button>
	<button type="button" class="play press absolute grid cursor-pointer place-items-center rounded-full bg-white text-black shadow-lg" aria-label="Play {mix.title}" onclick={play}>
		<HugeiconsIcon icon={PlayIcon} class="translate-x-[4%] [&_path]:fill-current" />
	</button>
</div>

<style>
	/* Everything scales with the card, so "Wednesday Afternoon" fits beside the button at any size. */
	.moment {
		container-type: inline-size;
	}
	.play {
		right: 4.7cqw;
		bottom: 6cqw;
		width: 12.8cqw;
		height: 12.8cqw;
	}
	.play :global(svg) {
		width: 46%;
		height: 46%;
	}
	.moment :global(.base) {
		padding-right: 20cqw;
	}
	.moment :global(.base b) {
		font-size: 6.7cqw;
		line-height: min(9.27cqw, 32.9px); /* DesignedCover's own, so the card stands as tall as the rest */
	}
	.moment :global(.base i) {
		font-size: 5cqw;
		line-height: min(7.56cqw, 20.9px);
	}
</style>
