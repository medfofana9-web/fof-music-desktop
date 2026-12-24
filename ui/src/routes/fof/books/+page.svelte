<script lang="ts">
	// Audiobooks: the books in your FOF library (tracks filed under Audiobooks: album = book,
	// artist = author, one track per chapter, as the web app kept them). Your place in every chapter
	// is kept, chapters play in order, and the speed is yours to set.
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { PlayIcon, BookOpen01Icon, Clock01Icon } from '@hugeicons/core-free-icons';
	import { playback } from '$lib/player.svelte';
	import { library as lib, data } from '$lib/fof.svelte';
	import type { CloudTrack } from '$lib/fof-library';
	import FofPage from '$lib/components/phone/fof/FofPage.svelte';
	import Section from '$lib/components/phone/fof/Section.svelte';
	import Row from '$lib/components/phone/fof/Row.svelte';
	import { continuing, playRows, setSpeed, spotOf } from '$lib/fof/spoken.svelte';
	import { cover, minutes } from '$lib/fof/media';

	const SPEEDS = [0.8, 1, 1.15, 1.25, 1.5, 1.75, 2];
	const isBook = (t: CloudTrack) => /audio ?books?/i.test(t.category);
	const natural = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
	const books = $derived.by(() => {
		const m = new Map<string, CloudTrack[]>();
		for (const t of data.songs) if (isBook(t)) m.set(t.album || t.title, [...(m.get(t.album || t.title) ?? []), t]);
		for (const ch of m.values()) ch.sort((a, b) => natural.compare(a.title, b.title));
		return [...m.entries()].sort((a, b) => natural.compare(a[0], b[0]));
	});
	const open = $derived(page.url.searchParams.get('b'));
	const chapters = $derived(books.find(([k]) => k === open)?.[1] ?? []);
	const art = (name: string, t?: CloudTrack) => t?.thumbnail || cover(name, '', ['#2a1d17', '#f0c2a2']);
	const secs = (d?: string) => (d ? d.split(':').reduce((a, x) => a * 60 + (+x || 0), 0) : 0);
	const cont = $derived(continuing(['book']).slice(0, 3));

	function play(ch: CloudTrack[], i: number, name: string) {
		const metas = ch.map((t) => ({ url: '', title: t.title, artist: t.artists, album: name, art: art(name, t), duration: secs(t.duration), kind: 'book' as const, ref: 'book:' + name }));
		void playRows(ch, metas, i, 'book', name);
	}
	function where(ch: CloudTrack[]) {
		let best = -1;
		let at = 0;
		ch.forEach((t, i) => {
			const s = spotOf(t.video_id);
			if (s && s.at > at) (best = i), (at = s.at);
		});
		return best;
	}
</script>

{#if open}
	{@const i = where(chapters)}
	<FofPage title={open} eyebrow={chapters[0]?.artists ?? 'Audiobook'} subtitle="{chapters.length} chapters" wash="20 55% 32%">
		<div class="mt-5 flex items-center gap-4">
			<img src={art(open, chapters[0])} alt="" class="size-[112px] shrink-0 rounded-xl bg-muted object-cover shadow-lg" />
			<button type="button" disabled={!chapters.length} class="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-primary text-[16px] font-semibold text-primary-foreground active:opacity-85 disabled:opacity-40" onclick={() => play(chapters, Math.max(0, i), open)}>
				<HugeiconsIcon icon={PlayIcon} class="size-5" />{i >= 0 ? `Continue · Chapter ${i + 1}` : 'Play'}
			</button>
		</div>
		<div class="rail -mx-5 mt-5 flex gap-2 overflow-x-auto px-5">
			{#each SPEEDS as s (s)}
				<button type="button" class="h-9 shrink-0 rounded-full px-3.5 text-[14px] font-semibold tabular-nums {Math.abs(playback.speed - s) < 0.01 ? 'bg-primary text-primary-foreground' : 'bg-foreground/[0.08]'}" onclick={() => setSpeed(s)}>{s}×</button>
			{/each}
		</div>
		<div class="-mx-2 mt-4">
			{#each chapters as t, k (t.key)}
				{@const s = spotOf(t.video_id)}
				<Row index={k + 1} title={t.title} subtitle={s && s.d ? `${minutes(s.d - s.t)} left` : minutes(secs(t.duration))} progress={s && s.d ? s.t / s.d : 0} active={playback.now?.videoId === t.video_id} onclick={() => play(chapters, k, open)} />
			{/each}
		</div>
	</FofPage>
{:else}
	<FofPage title="Audiobooks" wash="20 55% 32%">
		{#if cont.length}
			<Section title="Continue listening" icon={Clock01Icon} class="mt-7">
				<div class="-mx-2">
					{#each cont as s (s.id)}
						{@const name = s.ref?.slice(5) ?? ''}
						{@const ch = books.find(([k]) => k === name)?.[1] ?? []}
						<Row title={name || s.title} subtitle="{s.title} · {minutes(s.d - s.t)} left" art={s.art} progress={s.d ? s.t / s.d : 0} active={playback.now?.videoId === s.id} onclick={() => ch.length && play(ch, Math.max(0, ch.findIndex((t) => t.video_id === s.id)), name)} />
					{/each}
				</div>
			</Section>
		{/if}
		<Section title="Your books" icon={BookOpen01Icon} class={cont.length ? 'mt-9' : 'mt-7'}>
			{#if books.length}
				<div class="grid grid-cols-2 gap-3">
					{#each books as [name, ch] (name)}
						<button type="button" data-tap class="min-w-0 text-left active:scale-[0.97]" onclick={() => goto('/fof/books?b=' + encodeURIComponent(name))}>
							<img src={art(name, ch[0])} alt="" loading="lazy" class="aspect-square w-full rounded-xl bg-muted object-cover" />
							<span class="mt-2 block truncate text-[15px] font-semibold">{name}</span>
							<span class="block truncate text-[13px] text-muted-foreground">{ch[0].artists} · {ch.length} chapters</span>
						</button>
					{/each}
				</div>
			{:else}
				<p class="text-[15px] leading-relaxed text-muted-foreground">
					{lib.owner ? (lib.busy ? 'Loading your library…' : 'No audiobooks in your FOF library yet. Books added on the Mac or the web appear here.') : 'Sign in to your FOF library to see your audiobooks.'}
				</p>
			{/if}
		</Section>
		<a href="/fof/lectures" class="mt-6 flex h-12 items-center justify-center rounded-full bg-foreground/[0.08] text-[15px] font-medium active:opacity-70">Islamic stories and lectures</a>
	</FofPage>
{/if}
