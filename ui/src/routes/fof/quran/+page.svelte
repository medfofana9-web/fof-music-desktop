<script lang="ts">
	// Quran on the phone: where you left off, the verse of the day, your reciter, the two shelves the
	// web app featured (Imam Feysal Mohammed, the Quran in English), then every surah or your saved
	// verses. Same sources as the web app (src/lib/fof/quran.ts).
	import { onMount } from 'svelte';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { PlayIcon, ArrowRight01Icon, Mic01Icon, Bookmark01Icon, Quran01Icon, Search01Icon } from '@hugeicons/core-free-icons';
	import { playback } from '$lib/player.svelte';
	import FofPage from '$lib/components/phone/fof/FofPage.svelte';
	import Row from '$lib/components/phone/fof/Row.svelte';
	import Seg from '$lib/components/phone/fof/Seg.svelte';
	import Section from '$lib/components/phone/fof/Section.svelte';
	import { Q, loadQuran, currentReciter, recById, lastQuran, nowQuran, playSurah } from '$lib/fof/quran-state.svelte';
	import { verse, verseOfDay, FEYSAL, BARRETT, FALLBACK_RECITER } from '$lib/fof/quran';
	import { cover } from '$lib/fof/media';

	let tab = $state('surah');
	let q = $state('');
	let daily = $state<{ s: number; v: number; ar: string; en: string; name: string } | null>(null);

	onMount(() => {
		void loadQuran();
		const [s, v] = verseOfDay();
		verse(s, v).then((d) => (daily = d)).catch(() => {});
	});

	const r = $derived(currentReciter());
	const last = $derived(lastQuran());
	const lastSurah = $derived(last && Q.list ? Q.list[last.surah - 1] : null);
	const playing = $derived(nowQuran());
	const rows = $derived.by(() => {
		const s = q.trim().toLowerCase().replace(/[-']/g, '');
		if (!Q.list) return [];
		return Q.list.filter(
			(x) =>
				!s ||
				String(x.number) === s ||
				x.englishName.toLowerCase().replace(/[-']/g, '').includes(s) ||
				x.englishNameTranslation.toLowerCase().includes(s) ||
				x.name.includes(q.trim())
		);
	});
	const saved = $derived(Q.saved.slice().sort((a, b) => b.at - a.at));
	const arName = (n: string) => n.replace(/^سُورَةُ\s*/, '');

	function resume() {
		if (!last) return;
		const rec = recById(last.reciter) ?? (last.reciter === FALLBACK_RECITER.id ? FALLBACK_RECITER : r);
		void playSurah(rec, last.surah, last.verse || 1, last.verse ? undefined : last.t);
	}
</script>

<FofPage title="Quran" wash="150 45% 30%">
	{#if last && lastSurah}
		<button type="button" data-tap class="mt-5 flex w-full items-center gap-4 rounded-2xl bg-card/80 p-4 text-left ring-1 ring-foreground/[0.06] active:scale-[0.98]" onclick={resume}>
			<span class="min-w-0 flex-1">
				<span class="block text-[12px] font-semibold tracking-[0.12em] text-primary uppercase">Continue</span>
				<span class="mt-0.5 block truncate font-heading text-[20px] font-bold">{lastSurah.englishName}</span>
				<span class="block truncate text-[14px] text-muted-foreground">
					{last.verse ? `Verse ${last.verse} of ${lastSurah.numberOfAyahs}` : 'Where you stopped'} · {(recById(last.reciter) ?? r).name}
				</span>
				<span class="mt-2.5 block h-[3px] w-full overflow-hidden rounded-full bg-foreground/10">
					<span
						class="block h-full rounded-full bg-primary"
						style="width:{Math.max(3, (last.verse ? last.verse / lastSurah.numberOfAyahs : last.d ? last.t / last.d : 0.05) * 100)}%"
					></span>
				</span>
			</span>
			<span class="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
				<HugeiconsIcon icon={PlayIcon} class="size-5 translate-x-px" />
			</span>
		</button>
	{/if}

	{#if daily}
		<a href="/fof/quran/{daily.s}?v={daily.v}" class="mt-3 block rounded-2xl bg-card/60 p-4 ring-1 ring-foreground/[0.06] active:opacity-80">
			<p class="text-[12px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">Verse of the day · {daily.name} {daily.v}</p>
			<p dir="rtl" lang="ar" class="quran mt-3 text-right text-[24px] leading-[1.9]">{daily.ar}</p>
			<p class="mt-2 text-[15px] leading-relaxed text-foreground/80">{daily.en}</p>
		</a>
	{/if}

	<a href="/fof/quran/reciters" class="mt-3 flex h-14 items-center gap-3 rounded-2xl bg-card/60 px-4 ring-1 ring-foreground/[0.06] active:opacity-80">
		<HugeiconsIcon icon={Mic01Icon} class="size-5 text-primary/80" />
		<span class="text-[16px] font-medium">Reciter</span>
		<span class="ml-auto truncate text-[15px] text-muted-foreground">{r.name}</span>
		<HugeiconsIcon icon={ArrowRight01Icon} class="size-4 shrink-0 text-muted-foreground" />
	</a>

	<Section title="Featured" icon={Quran01Icon}>
		<div class="grid grid-cols-2 gap-3">
			<a href="/fof/quran/feysal" data-tap class="block active:scale-[0.97]">
				<img src="https://i.ytimg.com/vi/zYE9N8UUI30/hqdefault.jpg" alt="" class="aspect-square w-full rounded-xl bg-muted object-cover" />
				<span class="mt-2 block truncate text-[15px] font-semibold">{FEYSAL}</span>
				<span class="block text-[13px] text-muted-foreground">Recitation · Visual · Translation</span>
			</a>
			<a href="/fof/quran/english" data-tap class="block active:scale-[0.97]">
				<img src={cover(BARRETT.title, '', ['#14201c', '#cfe3d6'])} alt="" class="aspect-square w-full rounded-xl bg-muted object-cover" />
				<span class="mt-2 block truncate text-[15px] font-semibold">{BARRETT.title}</span>
				<span class="block text-[13px] text-muted-foreground">Read by {BARRETT.name}</span>
			</a>
		</div>
	</Section>

	<div class="mt-9">
		<Seg options={[['surah', 'Surahs'], ['saved', `Saved${Q.saved.length ? ' · ' + Q.saved.length : ''}`]]} bind:value={tab} />
	</div>

	{#if tab === 'surah'}
		<label class="mt-3 flex h-11 items-center gap-2 rounded-xl bg-foreground/[0.07] px-3">
			<HugeiconsIcon icon={Search01Icon} class="size-[18px] text-muted-foreground" />
			<input bind:value={q} type="search" placeholder="Surah name or number" class="h-full min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-muted-foreground" />
		</label>
		<div class="-mx-2 mt-2">
			{#each rows as s (s.number)}
				<Row
					index={s.number}
					title={s.englishName}
					subtitle="{s.englishNameTranslation} · {s.numberOfAyahs} verses"
					href="/fof/quran/{s.number}"
					active={playing?.surah === s.number && !!playback.now}
				>
					{#snippet trailing()}
						<span dir="rtl" lang="ar" class="quran pr-2 text-[20px] text-foreground/75">{arName(s.name)}</span>
					{/snippet}
				</Row>
			{:else}
				<p class="px-2 py-10 text-center text-[15px] text-muted-foreground">
					{Q.error || (Q.list ? `No surah matches “${q}”.` : 'Loading…')}
				</p>
			{/each}
		</div>
	{:else}
		<div class="mt-3 space-y-2.5">
			{#each saved as x (x.s + ':' + x.v)}
				{@const s = Q.list?.[x.s - 1]}
				<a href="/fof/quran/{x.s}?v={x.v}" class="flex items-center gap-3 rounded-2xl bg-card/60 px-4 py-3.5 ring-1 ring-foreground/[0.06] active:opacity-80">
					<HugeiconsIcon icon={Bookmark01Icon} class="size-5 shrink-0 text-primary" />
					<span class="text-[16px] font-medium">{s?.englishName ?? 'Surah ' + x.s} · {x.v}</span>
					<HugeiconsIcon icon={ArrowRight01Icon} class="ml-auto size-4 text-muted-foreground" />
				</a>
			{:else}
				<div class="px-6 py-12 text-center">
					<p class="text-[17px] font-semibold">No saved verses yet</p>
					<p class="mt-1 text-[15px] text-muted-foreground">Tap the bookmark beside any verse to keep it here.</p>
				</div>
			{/each}
		</div>
	{/if}
</FofPage>

<style>
	.quran {
		font-family: 'Geeza Pro', 'Noto Naskh Arabic', 'Amiri', serif;
	}
</style>
