<script lang="ts">
	// A show: follow it, play the newest, or any episode; your place in each episode is kept.
	import { page } from '$app/state';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { PlayIcon } from '@hugeicons/core-free-icons';
	import { playback } from '$lib/player.svelte';
	import FofPage from '$lib/components/phone/fof/FofPage.svelte';
	import Row from '$lib/components/phone/fof/Row.svelte';
	import { episodes, setSubscribed, subscriptions, type Episode, type Show } from '$lib/fof/podcasts';
	import { playSpoken, spotOf } from '$lib/fof/spoken.svelte';
	import { minutes, urlId } from '$lib/fof/media';

	let show = $state<Show | null>(null);
	let eps = $state<Episode[]>([]);
	let loading = $state(true);
	let following = $state(false);
	$effect(() => {
		const id = page.params.id ?? '';
		loading = true;
		following = subscriptions().some((s) => s.id === id);
		episodes(id).then((r) => {
			show = r.show;
			eps = r.episodes;
			loading = false;
		});
	});
	const date = (t: number) => (t ? new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
	const play = (i: number) => show && void playSpoken(eps, i, 'podcast', show.title);
</script>

{#if show}
	<FofPage title={show.title} eyebrow={show.author} subtitle="{show.genre}{eps.length ? ` · ${eps.length} episodes` : ''}" wash="300 40% 32%">
		<div class="mt-5 flex items-center gap-4">
			<img src={show.art} alt="" class="size-[112px] shrink-0 rounded-xl bg-muted object-cover shadow-lg" />
			<div class="flex flex-1 flex-col gap-2.5">
				<button type="button" disabled={!eps.length} class="flex h-11 items-center justify-center gap-2 rounded-full bg-primary text-[15px] font-semibold text-primary-foreground active:opacity-85 disabled:opacity-40" onclick={() => play(0)}>
					<HugeiconsIcon icon={PlayIcon} class="size-[18px]" /> Newest
				</button>
				<button
					type="button"
					class="h-11 rounded-full text-[15px] font-semibold active:opacity-70 {following ? 'bg-foreground/[0.08] text-foreground' : 'bg-foreground text-background'}"
					onclick={() => show && (following = setSubscribed($state.snapshot(show), !following).some((s) => s.id === show!.id))}
				>
					{following ? 'Following' : 'Follow'}
				</button>
			</div>
		</div>
		<div class="-mx-2 mt-6">
			{#each eps as e, i (e.id)}
				{@const s = spotOf(urlId(e.url) ?? '')}
				<Row
					title={e.title}
					subtitle={[date(e.date), s && s.d ? minutes(s.d - s.t) + ' left' : minutes(e.duration)].filter(Boolean).join(' · ')}
					progress={s && s.d ? s.t / s.d : 0}
					active={playback.now?.videoId === urlId(e.url)}
					onclick={() => play(i)}
				/>
			{:else}
				<p class="py-12 text-center text-[15px] text-muted-foreground">{loading ? 'Loading…' : 'No episodes to play.'}</p>
			{/each}
		</div>
	</FofPage>
{:else}
	<p class="py-24 text-center text-[15px] text-muted-foreground">{loading ? 'Loading…' : 'This show could not load.'}</p>
{/if}
