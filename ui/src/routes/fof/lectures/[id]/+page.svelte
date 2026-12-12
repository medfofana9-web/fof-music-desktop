<script lang="ts">
	// One Muslim Central series: play it in order, or pick a lecture; your place in each is kept.
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { PlayIcon } from '@hugeicons/core-free-icons';
	import { playback } from '$lib/player.svelte';
	import FofPage from '$lib/components/phone/fof/FofPage.svelte';
	import Row from '$lib/components/phone/fof/Row.svelte';
	import { catalog, episodesOf, seriesTitle, type Catalog } from '$lib/fof/lectures';
	import { playSpoken, spotOf } from '$lib/fof/spoken.svelte';
	import { minutes, urlId } from '$lib/fof/media';

	let cat = $state<Catalog | null>(null);
	let limit = $state(80);
	onMount(() => void catalog().then((c) => (cat = c)));
	const x = $derived(cat?.series.find((s) => s.id === page.params.id));
	const eps = $derived(x ? episodesOf(x) : []);
	const date = (t: number) => (t ? new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
	const play = (i: number) => x && void playSpoken(eps, i, 'lecture', seriesTitle(x));
	const sp = (url: string) => spotOf(urlId(url) ?? '');
	function more(node: HTMLElement) {
		const io = new IntersectionObserver(([e]) => e.isIntersecting && (limit += 80), { rootMargin: '600px 0px' });
		io.observe(node);
		return () => io.disconnect();
	}
</script>

{#if x}
	<FofPage title={x.group === 'prophets' ? 'Stories of the Prophets' : x.title} eyebrow={x.author} subtitle="{eps.length} lectures · Muslim Central" wash="35 50% 30%">
		<div class="mt-5 flex items-center gap-4">
			<img src={x.art} alt="" class="size-[112px] shrink-0 rounded-xl bg-muted object-cover shadow-lg" />
			<button type="button" class="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-primary text-[16px] font-semibold text-primary-foreground active:opacity-85" onclick={() => play(0)}>
				<HugeiconsIcon icon={PlayIcon} class="size-5" /> Play
			</button>
		</div>
		<div class="-mx-2 mt-5">
			{#each eps.slice(0, limit) as e, i (e.url)}
				{@const s = sp(e.url)}
				<Row
					title={e.title}
					subtitle={[date(x.episodes[i].date), s && s.d ? minutes(s.d - s.t) + ' left' : minutes(e.duration)].filter(Boolean).join(' · ')}
					progress={s && s.d ? s.t / s.d : 0}
					active={playback.now?.videoId === urlId(e.url)}
					onclick={() => play(i)}
				/>
			{/each}
			{#if eps.length > limit}<div {@attach more}></div>{/if}
		</div>
	</FofPage>
{:else}
	<p class="py-24 text-center text-[15px] text-muted-foreground">{cat ? 'This series is not in the catalog.' : 'Loading…'}</p>
{/if}
