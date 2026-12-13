<script lang="ts">
	// The frame every FOF feature page shares on the phone: a quiet color wash from the top (each
	// feature has its own hue, the way the Mac's pages take theirs from artwork), a small crimson
	// eyebrow, the large title, and the page's own content. Phone-only.
	import type { Snippet } from 'svelte';
	import { platform } from '$lib/platform.svelte';
	let {
		title,
		eyebrow = '',
		subtitle = '',
		wash = '350 60% 40%',
		actions,
		children
	}: { title: string; eyebrow?: string; subtitle?: string; wash?: string; actions?: Snippet; children: Snippet } = $props();
</script>

<div class="relative">
	<div
		class="pointer-events-none absolute inset-x-0 h-[420px] {platform.isPhone ? '-top-[calc(var(--safe-top)+var(--phone-header-h))]' : 'top-0'}"
		style="background:radial-gradient(120% 80% at 30% 0%, hsl({wash} / .34), transparent 70%)"
	></div>
	<div class="relative {platform.isPhone ? 'px-4 pt-2 pb-10' : 'mx-auto max-w-5xl px-6 pt-8 pb-16 lg:px-9'}">
		<div class="flex items-end justify-between gap-3">
			<div class="min-w-0">
				{#if eyebrow}<p class="text-[12px] font-semibold tracking-[0.14em] text-foreground/60 uppercase">{eyebrow}</p>{/if}
				<h1 class="font-heading text-[32px] leading-tight font-bold tracking-tight">{title}</h1>
			</div>
			{#if actions}<div class="flex shrink-0 items-center">{@render actions()}</div>{/if}
		</div>
		{#if subtitle}<p class="mt-1 text-[15px] leading-snug text-muted-foreground">{subtitle}</p>{/if}
		{@render children()}
	</div>
</div>
