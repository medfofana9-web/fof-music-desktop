<script lang="ts">
	// One list row for spoken word: artwork or a number, two lines, an optional listened bar, the
	// playing state in the accent. Tapping plays; the trailing slot holds a secondary action.
	import type { Snippet } from 'svelte';
	import { thumb } from '$lib/thumb';
	let {
		title,
		subtitle = '',
		art = '',
		index = '',
		progress = 0,
		active = false,
		href = '',
		dim = false,
		onclick,
		trailing
	}: {
		title: string;
		subtitle?: string;
		art?: string;
		index?: string | number;
		progress?: number;
		active?: boolean;
		href?: string;
		dim?: boolean;
		onclick?: () => void;
		trailing?: Snippet;
	} = $props();
</script>

<div class="flex items-center gap-1 rounded-xl active:bg-foreground/[0.06] {dim ? 'opacity-45' : ''}" data-tap>
	<svelte:element
		this={href ? 'a' : 'button'}
		{href}
		type={href ? undefined : 'button'}
		role={href ? undefined : 'button'}
		class="flex min-h-[60px] min-w-0 flex-1 items-center gap-3 py-2 pl-2 text-left"
		onclick={onclick}
	>
		{#if art}
			<img src={thumb(art, 120)} alt="" loading="lazy" class="size-12 shrink-0 rounded-lg bg-muted object-cover" />
		{:else if index !== ''}
			<span class="flex size-9 shrink-0 items-center justify-center text-[15px] font-semibold text-muted-foreground tabular-nums">{index}</span>
		{/if}
		<span class="min-w-0 flex-1">
			<span class="block truncate text-[16px] leading-snug font-medium {active ? 'text-primary' : ''}">{title}</span>
			{#if subtitle}<span class="block truncate text-[14px] leading-snug text-muted-foreground">{subtitle}</span>{/if}
			{#if progress > 0}
				<span class="mt-1.5 block h-[3px] w-full max-w-[160px] overflow-hidden rounded-full bg-foreground/10">
					<span class="block h-full rounded-full bg-primary" style="width:{Math.min(100, Math.max(3, progress * 100))}%"></span>
				</span>
			{/if}
		</span>
		{#if active}
			<span class="flex h-4 items-end gap-[2px] pr-1" aria-label="Playing">
				<i class="eq h-2 w-[3px] rounded-full bg-primary"></i><i class="eq h-3.5 w-[3px] rounded-full bg-primary [animation-delay:.2s]"></i><i
					class="eq h-2.5 w-[3px] rounded-full bg-primary [animation-delay:.4s]"
				></i>
			</span>
		{/if}
	</svelte:element>
	{#if trailing}<div class="flex shrink-0 items-center pr-1">{@render trailing()}</div>{/if}
</div>

<style>
	.eq {
		animation: eq 0.9s ease-in-out infinite alternate;
		transform-origin: bottom;
	}
	@keyframes eq {
		from {
			transform: scaleY(0.35);
		}
		to {
			transform: scaleY(1);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.eq {
			animation: none;
		}
	}
</style>
