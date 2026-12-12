<script lang="ts">
	// A topic: the books on it from every collection (the forty-hadith collections stay in their own place).
	import { page } from '$app/state';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { ArrowRight01Icon } from '@hugeicons/core-free-icons';
	import FofPage from '$lib/components/phone/fof/FofPage.svelte';
	import { TOPICS, topicBooks } from '$lib/fof/hadith';

	const id = $derived(page.params.id ?? '');
	const topic = $derived(TOPICS.find((t) => t[0] === id));
	const books = $derived(topicBooks(id));
</script>

<FofPage title={topic?.[1] ?? 'Topic'} eyebrow="Hadith" subtitle="{books.length} books · {books.reduce((a, x) => a + x.n, 0).toLocaleString('en-US')} hadith" wash="185 40% 30%">
	<div class="-mx-2 mt-4">
		{#each books as x (x.k + x.b)}
			<a href="/fof/hadith/{x.k}/{x.b}" class="flex min-h-[60px] items-center gap-3 rounded-xl px-2 py-2 active:bg-foreground/[0.06]">
				<span class="min-w-0 flex-1">
					<span class="block text-[16px] leading-snug font-medium">{x.name}</span>
					<span class="block text-[14px] text-muted-foreground">{x.coll} · {x.n} hadith</span>
				</span>
				<HugeiconsIcon icon={ArrowRight01Icon} class="size-4 shrink-0 text-muted-foreground" />
			</a>
		{/each}
	</div>
</FofPage>
