<script lang="ts">
	// Hadith: the hadith of the day, the collections (each in its own colors and Arabic title, as the
	// web app drew them), and topics gathered from every collection's book titles.
	import { onMount } from 'svelte';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { ArrowRight01Icon, Book02Icon, Layers01Icon, PlayIcon } from '@hugeicons/core-free-icons';
	import FofPage from '$lib/components/phone/fof/FofPage.svelte';
	import Section from '$lib/components/phone/fof/Section.svelte';
	import { COLLECTIONS, TOPICS, book, coll, daily, tint, topicCount, wordsAt, type Hadith } from '$lib/fof/hadith';
	import { readFrom, reading, stop, canSpeak } from '$lib/fof/voice.svelte';

	const d = daily();
	let today = $state<Hadith | null>(null);
	onMount(() => {
		book(d.k, d.b)
			.then((l) => (today = l.find((h) => h.n === d.n) ?? null))
			.catch(() => {});
	});
	const lead = (en: string) => {
		const at = wordsAt(en);
		const t = at > 0 ? en.slice(at) : en;
		return t.length > 260 ? t.slice(0, 250).replace(/\s+\S*$/, '') + '…' : t;
	};
	const fmt = (n: number) => n.toLocaleString('en-US');
	const dKey = `${d.k}:${d.b}`;
</script>

<FofPage title="Hadith" wash="185 40% 30%">
	{#if today}
		{@const c = coll(d.k)}
		<div class="mt-5 rounded-2xl bg-card/70 p-4 ring-1 ring-foreground/[0.06]">
			<p class="text-[12px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">Hadith of the day · {c?.name} {d.n}</p>
			<p class="mt-2.5 text-[17px] leading-relaxed">“{lead(today.en)}”</p>
			<div class="mt-4 flex items-center gap-2.5">
				<a href="/fof/hadith/{d.k}/{d.b}#h{d.n}" class="flex h-10 items-center rounded-full bg-foreground/[0.08] px-4 text-[15px] font-medium active:opacity-70">Read</a>
				{#if canSpeak()}
					<button
						type="button"
						class="flex h-10 items-center gap-2 rounded-full bg-primary px-4 text-[15px] font-semibold text-primary-foreground active:opacity-85"
						onclick={() => (reading.on && reading.key === dKey ? stop() : readFrom(dKey, [today!], 0))}
					>
						<HugeiconsIcon icon={PlayIcon} class="size-4" />{reading.on && reading.key === dKey ? 'Stop' : 'Listen'}
					</button>
				{/if}
			</div>
		</div>
	{/if}

	<Section title="Collections" icon={Book02Icon}>
		<div class="grid grid-cols-2 gap-3">
			{#each COLLECTIONS as c (c.k)}
				{@const [bg, fg] = tint(c.k)}
				<a href="/fof/hadith/{c.k}" data-tap class="relative flex aspect-[1/1.05] flex-col justify-between overflow-hidden rounded-2xl p-3.5 active:scale-[0.97]" style="background:{bg};color:{fg}">
					<span class="pointer-events-none absolute inset-2 rounded-xl border opacity-25" style="border-color:{fg}"></span>
					<span dir="rtl" lang="ar" class="arabic relative self-end text-[22px] leading-tight">{c.ar}</span>
					<span class="relative">
						<span class="block text-[16px] leading-tight font-semibold text-white">{c.name}</span>
						<span class="mt-0.5 block text-[13px] opacity-75">{fmt(c.count)} hadith</span>
					</span>
				</a>
			{/each}
		</div>
	</Section>

	<Section title="Topics" icon={Layers01Icon} sub="From every collection’s own book titles">
		<div class="-mx-2">
			{#each TOPICS as [id, name] (id)}
				<a href="/fof/hadith/topic/{id}" class="flex h-14 items-center rounded-xl px-2 active:bg-foreground/[0.06]">
					<span class="text-[16px] font-medium">{name}</span>
					<span class="ml-auto text-[14px] text-muted-foreground tabular-nums">{fmt(topicCount(id))}</span>
					<HugeiconsIcon icon={ArrowRight01Icon} class="ml-2 size-4 text-muted-foreground" />
				</a>
			{/each}
		</div>
	</Section>
</FofPage>

<style>
	.arabic {
		font-family: 'Geeza Pro', 'Noto Naskh Arabic', 'Amiri', serif;
	}
</style>
