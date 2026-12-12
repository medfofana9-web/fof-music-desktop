<script lang="ts">
	// One book of a collection: each hadith in English with the Prophet's own words set apart, the
	// Arabic beneath, the grading and what it means. Listen reads from any hadith onward.
	import { page } from '$app/state';
	import { tick } from 'svelte';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { PlayIcon, StopIcon } from '@hugeicons/core-free-icons';
	import FofPage from '$lib/components/phone/fof/FofPage.svelte';
	import { book, coll, gradeInfo, wordsAt, type Hadith } from '$lib/fof/hadith';
	import { readFrom, reading, stop, canSpeak } from '$lib/fof/voice.svelte';

	const k = $derived(page.params.k ?? '');
	const b = $derived(Number(page.params.b) || 1);
	const c = $derived(coll(k));
	const name = $derived(c?.books.find((x) => x[0] === b)?.[1] ?? '');
	const key = $derived(`${k}:${b}`);
	let list = $state<Hadith[] | null>(null);
	let failed = $state(false);
	let showAr = $state(true);
	$effect(() => {
		const [kk, bb] = [k, b];
		list = null;
		failed = false;
		book(kk, bb)
			.then((l) => {
				list = l;
				const h = location.hash.slice(2);
				if (h) void tick().then(() => document.getElementById('h' + h)?.scrollIntoView({ block: 'start' }));
			})
			.catch(() => (failed = true));
	});
	$effect(() => {
		if (reading.on && reading.key === key) document.getElementById('h' + reading.n)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
	});
	const split = (en: string) => {
		const at = wordsAt(en);
		return at > 0 ? [en.slice(0, at), en.slice(at)] : ['', en];
	};
	const listening = $derived(reading.on && reading.key === key);
</script>

<FofPage title={name || 'Book ' + b} eyebrow="{c?.name ?? ''} · Book {b}" wash="185 40% 30%">
	<div class="mt-5 flex items-center gap-2.5">
		{#if canSpeak()}
			<button
				type="button"
				disabled={!list?.length}
				class="flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-[15px] font-semibold text-primary-foreground active:opacity-85 disabled:opacity-40"
				onclick={() => (listening ? stop() : list && readFrom(key, list, 0))}
			>
				<HugeiconsIcon icon={listening ? StopIcon : PlayIcon} class="size-[18px]" />{listening ? 'Stop' : 'Listen'}
			</button>
		{/if}
		<button type="button" class="flex h-11 items-center rounded-full bg-foreground/[0.08] px-4 text-[15px] font-medium active:opacity-70" onclick={() => (showAr = !showAr)}>
			{showAr ? 'Hide Arabic' : 'Show Arabic'}
		</button>
	</div>

	<div class="mt-5 space-y-3">
		{#if list}
			{#each list as h, i (h.n)}
				{@const [intro, words] = split(h.en)}
				{@const g = gradeInfo(h.g)}
				{@const lit = listening && reading.n === h.n}
				<article id="h{h.n}" class="scroll-mt-24 rounded-2xl p-4 ring-1 transition-colors {lit ? 'bg-primary/[0.1] ring-primary/40' : 'bg-card/60 ring-foreground/[0.06]'}">
					<div class="flex items-center justify-between">
						<span class="text-[13px] font-semibold text-muted-foreground tabular-nums">{c?.name} {h.n}</span>
						{#if h.g}<span class="rounded-full bg-foreground/[0.08] px-2.5 py-0.5 text-[12px] font-semibold {/sahih/i.test(h.g) ? 'text-[#9fd1bf]' : /hasan/i.test(h.g) ? 'text-[#d6e09a]' : 'text-muted-foreground'}">{g?.[1] ?? h.g}</span>{/if}
					</div>
					<p class="mt-2.5 text-[16px] leading-relaxed text-foreground/90">
						{#if intro}<span class="text-foreground/60">{intro}</span>{/if}{words}
					</p>
					{#if showAr && h.ar}
						<p dir="rtl" lang="ar" class="arabic mt-3 text-right text-[20px] leading-[1.9] text-foreground/75">{h.ar}</p>
					{/if}
					<div class="mt-3 flex items-center justify-between">
						<span class="truncate pr-3 text-[13px] text-muted-foreground">{g?.[2] ?? ''}</span>
						{#if canSpeak()}
							<button type="button" class="-mr-2 flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-[14px] font-medium text-primary active:bg-primary/10" onclick={() => readFrom(key, list!, i)}>
								<HugeiconsIcon icon={PlayIcon} class="size-4" />From here
							</button>
						{/if}
					</div>
				</article>
			{/each}
		{:else}
			<p class="py-16 text-center text-[15px] text-muted-foreground">{failed ? 'This book could not load. Check your connection.' : 'Loading…'}</p>
		{/if}
	</div>
</FofPage>

<style>
	.arabic {
		font-family: 'Geeza Pro', 'Noto Naskh Arabic', 'Amiri', serif;
	}
</style>
