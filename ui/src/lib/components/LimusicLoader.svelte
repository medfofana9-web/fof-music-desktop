<script lang="ts">
	import {t} from '$lib/i18n.svelte';
	import {cn} from '$lib/utils';
	let {class: className=''}: {class?:string}=$props();
</script>
<svg viewBox="0 0 32 32" role="status" aria-label={t('common.loading')} class={cn('size-12 shrink-0 text-primary',className)}>
	{#each [10,19,27,16,10] as height,i}
		<rect x={2+i*6} y={(32-height)/2} width="4" rx="2" {height} fill="currentColor" style:animation-delay={-i*.13+'s'}/>
	{/each}
</svg>
<style>
	@media (prefers-reduced-motion:no-preference){
		rect{transform-origin:center;animation:pulse .85s ease-in-out infinite alternate}
		@keyframes pulse{to{transform:scaleY(.34);opacity:.55}}
	}
</style>
