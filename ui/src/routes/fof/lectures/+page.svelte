<script lang="ts">
	// Islamic lectures and stories from Muslim Central, on the web app's shelves: the prophets, Mufti
	// Menk's reminders, al-Khidr, the companions, the jinn, the Day of Judgement, Shaykh Shady.
	import { onMount } from 'svelte';
	import { Clock01Icon, Mosque01Icon, Mic01Icon, Book02Icon, UserGroupIcon, Moon02Icon, Sun03Icon } from '@hugeicons/core-free-icons';
	import { playback } from '$lib/player.svelte';
	import FofPage from '$lib/components/phone/fof/FofPage.svelte';
	import Section from '$lib/components/phone/fof/Section.svelte';
	import Row from '$lib/components/phone/fof/Row.svelte';
	import { catalog, shelves, type Catalog } from '$lib/fof/lectures';
	import { continuing, playSpoken } from '$lib/fof/spoken.svelte';
	import { minutes } from '$lib/fof/media';

	let cat = $state<Catalog | null>(null);
	let failed = $state(false);
	onMount(() => {
		catalog().then((c) => (c ? (cat = c) : (failed = true)), () => (failed = true));
	});
	const list = $derived(cat ? shelves(cat) : []);
	const cont = $derived(continuing(['lecture']).slice(0, 4));
	const hours = (n: number) => Math.round(n / 3600);
	const ICONS = { prophets: Mosque01Icon, menk: Mic01Icon, khidr: Book02Icon, sahaba: UserGroupIcon, jinn: Moon02Icon, judgement: Sun03Icon, shady: Mic01Icon } as Record<string, typeof Mosque01Icon>;
</script>

<FofPage title="Lectures" eyebrow="Muslim Central" subtitle="Human-voiced lectures and stories, free." wash="35 50% 30%">
	{#if cont.length}
		<Section title="Continue listening" icon={Clock01Icon} class="mt-7">
			<div class="-mx-2">
				{#each cont as s (s.id)}
					<Row
						title={s.title}
						subtitle="{s.artist} · {minutes(s.d - s.t)} left"
						art={s.art}
						progress={s.d ? s.t / s.d : 0}
						active={playback.now?.videoId === s.id}
						onclick={() => s.url && playSpoken([{ url: s.url, title: s.title, artist: s.artist, art: s.art, album: s.album, duration: s.d, kind: 'lecture', ref: s.ref }], 0, 'lecture', s.album || 'Lectures')}
					/>
				{/each}
			</div>
		</Section>
	{/if}
	{#each list as shelf, i (shelf.key)}
		<Section title={shelf.title} icon={ICONS[shelf.key] ?? Mosque01Icon} sub={shelf.sub} class={i === 0 && !cont.length ? 'mt-7' : 'mt-9'}>
			<div class="rail -mx-4 flex gap-3 overflow-x-auto px-4 pb-1">
				{#each shelf.series as x (x.id)}
					{@const secs = x.episodes.reduce((a, e) => a + (e.duration || 0), 0)}
					<a href="/fof/lectures/{x.id}" data-tap class="w-[140px] shrink-0 active:scale-[0.97]">
						<img src={x.art} alt="" loading="lazy" class="aspect-square w-full rounded-xl bg-muted object-cover" />
						<span class="mt-2 block truncate text-[15px] font-semibold">{shelf.byAuthor ? x.author : x.title}</span>
						<span class="block truncate text-[13px] text-muted-foreground">{x.episodes.length} lectures{hours(secs) ? ` · ${hours(secs)} hr` : ''}</span>
					</a>
				{/each}
			</div>
		</Section>
	{:else}
		<p class="py-16 text-center text-[15px] text-muted-foreground">{failed ? 'The lectures could not load.' : 'Loading from Muslim Central…'}</p>
	{/each}
</FofPage>
