<script lang="ts">
	// An inset grouped list (iOS Settings): rounded card, hairline dividers between rows.
	import type { Snippet } from 'svelte';
	let { children, footer = '', class: cls = '' }: { children: Snippet; footer?: string; class?: string } = $props();
</script>

<div class={cls}>
	<div class="divide-y divide-foreground/[0.07] overflow-hidden rounded-2xl bg-card/70 ring-1 ring-foreground/[0.06]">
		{@render children()}
	</div>
	{#if footer}<p class="mt-2 px-4 text-[13px] leading-snug text-muted-foreground">{footer}</p>{/if}
</div>
