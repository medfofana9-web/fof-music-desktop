<script lang="ts">
	// The iPhone's search while you type: big rows on the page itself, songs first. A song plays from
	// here and the list stays, so the next pick is one tap away.
	import { onDestroy, untrack } from 'svelte';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { HistoryIcon, Search01Icon } from '@hugeicons/core-free-icons';
	import { warm, type BrowseItem } from '$lib/api';
	import { asSong, openItem, rowMeta } from '$lib/browse';
	import { playback } from '$lib/player.svelte';
	import { quickSearch, type Quick } from '$lib/quicksearch';
	import { starting } from '$lib/starting.svelte';
	import { holding } from '$lib/fit.svelte';
	import { thumb } from '$lib/thumb';
	import { t } from '$lib/i18n.svelte';
	import ItemMenu from '../ItemMenu.svelte';
	import LogoMark from '../LogoMark.svelte';
	import StartRing from '../StartRing.svelte';

	let { query, onsearch, onpick }: { query: string; onsearch: (q: string) => void; onpick: () => void } = $props();

	let got = $state.raw<Quick | null>(null);
	let failed = $state(false);
	let wait: ReturnType<typeof setTimeout> | undefined;
	let warmer: ReturnType<typeof setTimeout> | undefined;

	// The last answer stays up while the next one is on its way: the page never blinks between letters.
	$effect(() => {
		const q = query.trim();
		clearTimeout(wait);
		let alive = true;
		wait = setTimeout(async () => {
			try {
				const next = await quickSearch(q, 12);
				if (!alive) return;
				got = next;
				failed = false;
				// Typing has stopped on these: the first ones are looked up now, not at the tap.
				clearTimeout(warmer);
				warmer = setTimeout(() => void warm(next.items.filter((i) => i.kind === 'song').slice(0, 2).map(asSong)), 450);
			} catch {
				if (alive && !untrack(() => got)) failed = true;
			}
		}, 220);
		return () => {
			alive = false;
			clearTimeout(wait);
			clearTimeout(warmer);
		};
	});
	onDestroy(() => clearTimeout(warmer));

	function pick(item: BrowseItem) {
		// The keyboard goes, and the mini player it covered shows the song.
		if (item.kind === 'song') (document.activeElement as HTMLElement | null)?.blur();
		onpick();
		openItem(item);
	}
</script>

{#snippet homes(item: BrowseItem)}
	{@const lists = holding(asSong(item))}
	{#if lists.length}
		<span class="mt-1 block truncate text-[13.5px] leading-tight font-medium text-foreground/85">In {lists.map((p) => p.title).join(', ')}</span>
	{/if}
{/snippet}

<div id="search-live" class="flex flex-col" aria-live="polite">
	{#if got}
		{#each got.items as item (item.kind + item.id)}
			{@const on = starting.song?.video_id === item.id}
			<div class="flex items-center border-b border-foreground/[0.07]" data-ctx>
				<button type="button" class="flex min-w-0 flex-1 items-center gap-3.5 py-[9px] text-left transition-opacity active:opacity-60" onclick={() => pick(item)}>
					<span class="relative size-[62px] shrink-0 overflow-hidden {item.kind === 'artist' ? 'rounded-full' : 'rounded-[11px]'}">
						{#if item.thumbnail}
							<img src={thumb(item.thumbnail, 200)} alt="" class="h-full w-full object-cover {on ? 'brightness-[.45]' : ''}" />
						{:else}
							<span class="flex h-full w-full items-center justify-center bg-muted text-muted-foreground/30"><LogoMark class="size-3/4" /></span>
						{/if}
						{#if on}<StartRing class="size-[26px]" />{/if}
					</span>
					<span class="min-w-0 flex-1">
						<span class="block truncate text-[18.5px] leading-tight font-semibold tracking-[-0.018em] {playback.now?.videoId === item.id ? 'text-primary' : ''}">{item.title}</span>
						<span class="mt-[3px] block truncate text-[15.5px] leading-tight text-foreground/60">{on ? 'Starting…' : item.kind === 'song' ? item.subtitle : rowMeta(item)}</span>
						{#if item.kind === 'song' && !on}{@render homes(item)}{/if}
					</span>
				</button>
				<ItemMenu {item} triggerClass="grid size-11 shrink-0 place-items-center text-foreground/50 active:opacity-60 [&_svg]:size-[22px]" />
			</div>
		{/each}
		{#each got.queries.slice(0, 4) as q (q.text)}
			<button type="button" class="flex w-full items-center gap-3.5 border-b border-foreground/[0.07] py-[15px] text-left transition-opacity active:opacity-60" onclick={() => onsearch(q.text)}>
				<HugeiconsIcon icon={Search01Icon} altIcon={HistoryIcon} showAlt={q.history} class="mx-1 size-[21px] shrink-0 text-foreground/45" />
				<span class="truncate text-[18px]">{q.text}</span>
			</button>
		{/each}
		{#if !got.items.length && !got.queries.length}
			<p class="py-4 text-[16px] text-foreground/60">{t('common.nothing_quick')}</p>
		{/if}
		<button type="button" class="py-4 text-left text-[16px] font-medium text-foreground/60 transition-opacity active:opacity-60" onclick={() => onsearch(query)}>
			{t('common.all_results_for', { query: query.trim() })}
		</button>
	{:else if failed}
		<p class="py-4 text-[16px] text-foreground/60">{t('errors.unreachable')}</p>
	{:else}
		{#each [70, 55, 64, 48, 60] as w (w)}
			<div class="flex items-center gap-3.5 border-b border-foreground/[0.07] py-[9px]">
				<div class="size-[62px] shrink-0 rounded-[11px] bg-foreground/[0.07]"></div>
				<div class="flex-1"><div class="h-[18px] rounded bg-foreground/[0.07]" style="width:{w}%"></div><div class="mt-2 h-[14px] w-2/5 rounded bg-foreground/[0.07]"></div></div>
			</div>
		{/each}
	{/if}
</div>
