<script lang="ts">
	// Home's way into New From Your Artists: the newest covers. Drawn from what was found last time,
	// so it is there with the page; nothing is shown until there is something.
	import { onMount } from 'svelte';
	import { ArrowRight01Icon } from '@hugeicons/core-free-icons';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { goto } from '$app/navigation';
	import type { BrowseItem } from '$lib/api';
	import { hrefFor } from '$lib/browse';
	import { newness } from '$lib/releases';
	import { lookForReleases, releases } from '$lib/releases.svelte';
	import { thumb } from '$lib/thumb';

	let { wide = false }: { wide?: boolean } = $props();
	const now = Date.now();
	// Well after launch: Home and the first song come first.
	onMount(() => {
		const t = setTimeout(() => void lookForReleases(), 12_000);
		return () => clearTimeout(t);
	});
	const list = $derived(releases.list.slice(0, wide ? 8 : 12));
</script>

{#if list.length}
	<a href="/new" class="{wide ? 'mt-10 mb-4' : 'phone-h2 mt-7'} flex w-fit items-center gap-1 {wide ? 'font-heading text-xl font-semibold tracking-tight' : ''}">
		New from your artists<HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2.4} class="size-[19px] text-foreground/45" />
	</a>
	<div class={wide ? 'grid grid-cols-6 gap-4 xl:grid-cols-8' : 'phone-rail gap-3'}>
		{#each list as r, i (r.item.id)}
			<button type="button" class="{wide ? `min-w-0 cursor-pointer ${i > 5 ? 'hidden xl:block' : ''}` : 'press w-[37vw] max-w-[168px] shrink-0'} text-left" onclick={() => goto(hrefFor(r.item as BrowseItem))}>
				<img src={thumb(r.item.thumbnail, 400)} alt="" loading="lazy" class="aspect-square w-full bg-foreground/[0.07] object-cover {wide ? 'rounded-xl' : 'rounded-[12px]'}" />
				<span class="mt-2 block truncate {wide ? 'text-[13px]' : 'text-[14px]'} font-medium">{r.item.title}</span>
				<span class="mt-0.5 block truncate {wide ? 'text-xs' : 'text-[13px]'} text-foreground/55">{newness(r, now) ? `${newness(r, now)} · ` : ''}{r.artist.name}</span>
			</button>
		{/each}
	</div>
{/if}
