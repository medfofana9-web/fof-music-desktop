<script lang="ts">
	// One cover, whatever it is: the user's own list as a card with its name on it, anything else its
	// artwork, fading in over a quiet ground so nothing pops. `box` is the shape, `sub` the card's line.
	import type { BrowseItem } from '$lib/api';
	import { thumb } from '$lib/thumb';
	import LogoMark from '../LogoMark.svelte';
	import DesignedCover, { isDesigned, markOf } from '../DesignedCover.svelte';

	let { item, size = 400, sub = '', class: cls = '' }: { item: BrowseItem; size?: number; sub?: string; class?: string } = $props();
	let failed = $state(0);
	let ready = $state(false);
	$effect(() => {
		item.thumbnail;
		failed = 0;
	});
	const src = $derived(failed === 0 ? thumb(item.thumbnail, size) : item.thumbnail);
</script>

{#if isDesigned(item)}
	<DesignedCover title={item.title} art={item.thumbnail} mark={markOf(item.id)} card {sub} class={cls} />
{:else}
	<div class="relative aspect-square overflow-hidden bg-muted {cls}">
		{#if src && failed < 2}
			<img
				{src}
				alt=""
				draggable="false"
				class="h-full w-full object-cover transition-opacity duration-200 {ready ? '' : 'opacity-0'}"
				onload={() => (ready = true)}
				onerror={() => (failed = failed === 0 && src !== item.thumbnail ? 1 : 2)}
			/>
		{:else}
			<LogoMark class="absolute inset-0 m-auto size-1/2 text-muted-foreground/25" />
		{/if}
	</div>
{/if}
