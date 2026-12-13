<script lang="ts">
	// One collection: its books, each with how many hadith it holds.
	import { page } from '$app/state';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { ArrowRight01Icon } from '@hugeicons/core-free-icons';
	import FofPage from '$lib/components/phone/fof/FofPage.svelte';
	import { coll } from '$lib/fof/hadith';

	const c = $derived(coll(page.params.k ?? ''));
</script>

<FofPage title={c?.name ?? 'Hadith'} eyebrow={c?.by ?? ''} subtitle={c ? `${c.books.length} books · ${c.count.toLocaleString('en-US')} hadith` : 'Not found'} wash="185 40% 30%">
	<div class="-mx-2 mt-4">
		{#each c?.books ?? [] as [b, name, n] (b)}
			<a href="/fof/hadith/{c?.k}/{b}" class="flex min-h-[58px] items-center gap-3 rounded-xl px-2 py-2 active:bg-foreground/[0.06]">
				<span class="w-8 shrink-0 text-center text-[15px] font-semibold text-muted-foreground tabular-nums">{b}</span>
				<span class="min-w-0 flex-1">
					<span class="block text-[16px] leading-snug font-medium">{name}</span>
					<span class="block text-[14px] text-muted-foreground">{n} hadith</span>
				</span>
				<HugeiconsIcon icon={ArrowRight01Icon} class="size-4 shrink-0 text-muted-foreground" />
			</a>
		{/each}
	</div>
</FofPage>
