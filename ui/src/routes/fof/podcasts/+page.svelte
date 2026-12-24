<script lang="ts">
	// Podcasts: search the Apple Podcasts directory as you type, pick up where you stopped, your
	// shows, and the web app's topics.
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Search01Icon, Clock01Icon, PodcastIcon, Cancel01Icon } from '@hugeicons/core-free-icons';
	import { playback } from '$lib/player.svelte';
	import FofPage from '$lib/components/phone/fof/FofPage.svelte';
	import Section from '$lib/components/phone/fof/Section.svelte';
	import Row from '$lib/components/phone/fof/Row.svelte';
	import { TOPICS, search, subscriptions, type Show } from '$lib/fof/podcasts';
	import { continuing, playSpoken } from '$lib/fof/spoken.svelte';
	import { minutes } from '$lib/fof/media';

	let q = $state('');
	let results = $state<Show[]>([]);
	let busy = $state(false);
	let topic = $state('');
	const subs = subscriptions();
	// Nothing followed yet: a few shows from the first topics instead of an empty page.
	let ideas = $state<{ name: string; shows: Show[] }[]>([]);
	$effect(() => {
		if (subs.length || ideas.length) return;
		for (const tp of TOPICS.slice(0, 3))
			void search(tp.term)
				.then((shows) => shows.length && (ideas = [...ideas, { name: tp.name, shows: shows.slice(0, 8) }]))
				.catch(() => {});
	});
	const cont = $derived(continuing(['podcast']).slice(0, 5));
	let gen = 0;
	$effect(() => {
		const term = (q.trim() || topic).trim();
		const my = ++gen;
		if (!term) return void ((results = []), (busy = false));
		busy = true;
		const t = setTimeout(async () => {
			const r = await search(term).catch(() => []); // offline: "No shows found", not a spinner for good
			if (my === gen) {
				results = r;
				busy = false;
			}
		}, 280);
		return () => clearTimeout(t);
	});
</script>

<FofPage title="Podcasts" wash="300 40% 32%">
	<label class="mt-4 flex h-11 items-center gap-2 rounded-xl bg-foreground/[0.07] px-3">
		<HugeiconsIcon icon={Search01Icon} class="size-[18px] text-muted-foreground" />
		<input bind:value={q} type="search" placeholder="Search podcasts" class="h-full min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-muted-foreground" oninput={() => (topic = '')} />
		{#if q}<button type="button" aria-label="Clear" class="text-muted-foreground" onclick={() => (q = '')}><HugeiconsIcon icon={Cancel01Icon} class="size-[18px]" /></button>{/if}
	</label>
	<div class="rail -mx-5 mt-3 flex gap-2 overflow-x-auto px-5">
		{#each TOPICS as t (t.key)}
			<button
				type="button"
				class="h-9 shrink-0 rounded-full px-4 text-[14px] font-semibold {topic === t.term ? 'bg-primary text-primary-foreground' : 'bg-foreground/[0.08]'}"
				onclick={() => ((q = ''), (topic = topic === t.term ? '' : t.term))}>{t.name}</button
			>
		{/each}
	</div>

	{#if q.trim() || topic}
		<div class="-mx-2 mt-4">
			{#each results as s (s.id)}
				<Row title={s.title} subtitle="{s.author}{s.count ? ` · ${s.count} episodes` : ''}" art={s.art} href="/fof/podcasts/{s.id}" />
			{:else}
				<p class="py-12 text-center text-[15px] text-muted-foreground">{busy ? 'Searching…' : 'No shows found.'}</p>
			{/each}
		</div>
	{:else}
		{#if cont.length}
			<Section title="Continue listening" icon={Clock01Icon} class="mt-8">
				<div class="-mx-2">
					{#each cont as s (s.id)}
						<Row
							title={s.title}
							subtitle="{s.album || s.artist} · {minutes(s.d - s.t)} left"
							art={s.art}
							progress={s.d ? s.t / s.d : 0}
							active={playback.now?.videoId === s.id}
							onclick={() => s.url && playSpoken([{ url: s.url, title: s.title, artist: s.artist, art: s.art, album: s.album, duration: s.d, kind: 'podcast', ref: s.ref }], 0, 'podcast', s.album || 'Podcasts')}
						/>
					{/each}
				</div>
			</Section>
		{/if}
		{#if subs.length}
		<Section title="Your shows" icon={PodcastIcon} class="mt-8">
				<div class="grid grid-cols-3 gap-3">
					{#each subs as s (s.id)}
						<a href="/fof/podcasts/{s.id}" data-tap class="min-w-0 active:scale-[0.97]">
							<img src={s.art} alt="" loading="lazy" class="aspect-square w-full rounded-xl bg-muted object-cover" />
							<span class="mt-1.5 block truncate text-[14px] font-medium">{s.title}</span>
						</a>
					{/each}
				</div>
		</Section>
		{:else}
			{#each ideas as idea (idea.name)}
				<Section title={idea.name} class="mt-8">
					<div class="phone-rail -mx-5 flex gap-3 overflow-x-auto px-5">
						{#each idea.shows as s (s.id)}
							<a href="/fof/podcasts/{s.id}" class="press w-[37vw] max-w-[168px] shrink-0">
								<img src={s.art} alt="" loading="lazy" class="aspect-square w-full rounded-[12px] bg-muted object-cover" />
								<span class="mt-2 block truncate text-[14px]">{s.title}</span>
							</a>
						{/each}
					</div>
				</Section>
			{:else}
				<p class="mt-8 text-[15px] text-muted-foreground">Search for a show and follow it to keep it here.</p>
			{/each}
		{/if}
	{/if}
</FofPage>
