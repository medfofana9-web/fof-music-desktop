<script lang="ts">
	// A section on a FOF page: the app's own heading (crimson icon, bold title) and an optional line
	// under it.
	import type { Snippet } from 'svelte';
	import type { IconSvgElement } from '@hugeicons/svelte';
	import SectionHeading from '../../SectionHeading.svelte';
	let {
		title,
		icon,
		sub = '',
		onMore,
		children,
		class: cls = 'mt-9'
	}: { title: string; icon?: IconSvgElement; sub?: string; onMore?: () => void; children: Snippet; class?: string } = $props();
</script>

<section class={cls}>
	<SectionHeading {title} {icon} {onMore} />
	{#if sub}<p class="-mt-3 mb-3 text-[14px] text-muted-foreground">{sub}</p>{/if}
	{@render children()}
</section>
