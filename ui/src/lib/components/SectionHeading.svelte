<script lang="ts">
	// One header for every section on home (and every shelf elsewhere), so the page reads as one
	// document instead of a stack of unrelated widgets.
	//
	// Type does the work a rule used to. There was a line from the title out to the trailing action,
	// on every section of every page, and with a dozen shelves that is a dozen lines boxing the feed
	// in (#319). A title set larger and bolder than anything in the row under it separates the
	// sections on its own, with the page's spacing between them.
	import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/svelte';
	import { ArrowRight01Icon } from '@hugeicons/core-free-icons';
	import type { Snippet } from 'svelte';
	import { t } from '$lib/i18n.svelte';
	import { platform } from '$lib/platform.svelte';

	let {
		title,
		icon,
		strokeWidth,
		onMore,
		moreLabel,
		children
	}: {
		title: string;
		/** Says what the section holds at a glance. Optional: not every section has a kind. */
		icon?: IconSvgElement;
		/** The icon's line weight, where a page draws its icons heavier than the default. */
		strokeWidth?: number;
		/** Renders the trailing "See all"; the title becomes a second way to click it. */
		onMore?: () => void;
		moreLabel?: string;
		/** Controls at the far end, before "See all". */
		children?: Snippet;
	} = $props();
	const more = $derived(moreLabel ?? t('common.see_all'));
</script>

<div class="mb-4 flex items-center gap-2.5">
	<!-- `icon` is still accepted but no longer drawn: the quiet style lets the title alone carry the
	     section, as Apple Music's shelves do. -->
	{#if onMore}
		<button class="flex min-w-0 cursor-pointer items-center gap-1 text-left" onclick={onMore} title="{more} {title}">
			<h2 class="truncate font-heading text-[21px] font-bold tracking-[-0.025em]">{title}</h2>
			{#if platform.isPhone}<HugeiconsIcon icon={ArrowRight01Icon} class="size-[17px] shrink-0 text-foreground/35" />{/if}
		</button>
	{:else}
		<h2 class="min-w-0 truncate font-heading text-[21px] font-bold tracking-[-0.025em]">{title}</h2>
	{/if}
	<div class="min-w-6 flex-1"></div>
	{@render children?.()}
	{#if onMore && !platform.isPhone}
		<button
			class="flex shrink-0 cursor-pointer items-center gap-0.5 text-[13px] text-muted-foreground transition-colors hover:text-foreground"
			onclick={onMore}
		>
			{more}
			<HugeiconsIcon icon={ArrowRight01Icon} class="h-3.5 w-3.5" />
		</button>
	{/if}
</div>
