<script lang="ts">
	// DJ Flow's own page: what is playing, what is coming in, and the order from here.
	import { page } from '$app/state';
	import type { SongItem } from '$lib/api';
	import FlowCard from '$lib/components/FlowCard.svelte';
	import LogoMark from '$lib/components/LogoMark.svelte';
	import StartRing from '$lib/components/StartRing.svelte';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { PlayIcon } from '@hugeicons/core-free-icons';
	import { readAll } from '$lib/fit.svelte';
	import { flowOrder } from '$lib/flow';
	import { flow, playFlow } from '$lib/flow.svelte';
	import * as api from '$lib/api';
	import { library, playback, toast } from '$lib/player.svelte';
	import { platform } from '$lib/platform.svelte';
	import { starting } from '$lib/starting.svelte';
	import { thumb } from '$lib/thumb';

	const id = $derived(page.params.id ?? '');
	const list = $derived(library.items.find((p) => p.id === id));
	const name = $derived(list?.title ?? page.url.searchParams.get('title') ?? 'Playlist');
	let songs = $state.raw<SongItem[] | null>(null);
	let reading: Promise<SongItem[] | null> | null = null;
	$effect(() => {
		const pid = id;
		songs = null;
		reading = readAll(pid).then(
			async (l) => {
				Object.assign(flow.traits, await api.flowKnown(l.map((s) => s.video_id)).catch(() => ({})));
				if (pid === id) songs = l;
				return l;
			},
			() => null
		);
	});
	const live = $derived(flow.playing === id && playback.queue.sourceId === id);
	const q = $derived(playback.queue);
	/** The queue itself while it plays; otherwise the order Play would give. */
	const order = $derived(live ? q.items.slice(q.currentIndex, q.currentIndex + 60) : songs ? flowOrder(songs, flow.traits) : []);
	const here = $derived(order[0]);
	const next = $derived(order[1]);
	const bpm = (s: SongItem) => {
		const t = flow.traits[s.video_id];
		return t && t.sure >= 0.08 ? `${Math.round(t.bpm)} BPM` : '';
	};
	function play(s: SongItem | null) {
		if (live && s) return void api.playIndex(q.items.indexOf(s)).catch((e) => toast.error(String(e)));
		if (songs) void playFlow(list ?? { kind: 'playlist', id, title: name }, songs, s).catch((e) => toast.error(String(e)));
	}
</script>

{#snippet art(s: SongItem, cls: string)}
	{#if s.thumbnail}<img src={thumb(s.thumbnail, 480)} alt="" class="aspect-square w-[52%] object-cover {cls}" />{:else}<span class="grid aspect-square w-[52%] place-items-center bg-foreground/[0.07] {cls}"><LogoMark class="size-1/2 text-foreground/20" /></span>{/if}
{/snippet}

<div class="mx-auto w-full max-w-[720px] {platform.isPhone ? 'px-5 pt-1 pb-6' : 'p-8 pb-16'}">
	<p class="text-[14px] font-semibold text-foreground/55">{name}</p>
	<h1 class="mt-0.5 mb-4 font-heading text-[30px] leading-[1.1] font-bold tracking-[-0.028em]">DJ Flow</h1>
	<FlowCard {id} title={name} songs={async () => reading} framed={false} />

	{#if here && next}
		<div class="mx-auto max-w-[440px]">
			<div class="relative mt-6 flex justify-between">
				{@render art(here, 'rounded-[16px]')}
				{@render art(next, 'flow-in -ml-[4%] rounded-[16px]')}
			</div>
			<div class="mt-3 flex justify-between gap-4">
				<div class="min-w-0 flex-1"><p class="truncate text-[16px] font-semibold tracking-[-0.01em]">{here.title}</p><p class="mt-0.5 text-[14px] text-foreground/60">{live ? 'Playing now' : 'Opens the set'}</p></div>
				<div class="min-w-0 flex-1 text-right"><p class="truncate text-[16px] font-semibold tracking-[-0.01em]">{next.title}</p><p class="mt-0.5 text-[14px] text-foreground/60">Coming in next</p></div>
			</div>
			<svg viewBox="0 0 350 46" class="mt-4 w-full" aria-hidden="true"><path d="M2 8H130C190 8 180 40 240 40H348" stroke="currentColor" stroke-width="4" fill="none" stroke-linecap="round" opacity=".32" /><path d="M2 40H130C190 40 180 8 240 8H348" stroke="currentColor" stroke-width="4" fill="none" stroke-linecap="round" /></svg>
		</div>
		{#if !live}
			<button type="button" class="press mt-5 flex h-[50px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-foreground text-[17px] font-semibold text-background disabled:opacity-40" onclick={() => play(null)} disabled={!flow.on[id]}><HugeiconsIcon icon={PlayIcon} class="size-[19px] fill-current" />Play the flow</button>
		{/if}
		<h2 class="mt-7 mb-1 text-[20px] font-bold tracking-[-0.022em]">Up next</h2>
		{#each order.slice(1) as s, i (`${s.video_id}:${i}`)}
			<button type="button" class="flex w-full cursor-pointer items-center gap-3 py-2 text-left {i ? 'border-t border-foreground/[0.08]' : ''}" onclick={() => play(s)} aria-label="Play {s.title}">
				<span class="relative block size-[52px] shrink-0 overflow-hidden rounded-[10px] bg-foreground/[0.07]">
					{#if s.thumbnail}<img src={thumb(s.thumbnail, 160)} alt="" loading="lazy" class="size-full object-cover {starting.song?.video_id === s.video_id ? 'brightness-[.45]' : ''}" />{/if}
					{#if starting.song?.video_id === s.video_id}<StartRing class="size-[22px]" />{/if}
				</span>
				<span class="min-w-0 flex-1"><span class="block truncate text-[16px] leading-tight font-semibold tracking-[-0.01em]">{s.title}</span><span class="mt-1 block truncate text-[14px] leading-tight text-foreground/60">{s.artists}</span></span>
				<span class="shrink-0 text-[13px] text-foreground/45 tabular-nums">{bpm(s)}</span>
			</button>
		{/each}
	{:else if !songs}
		<div class="mx-auto mt-6 aspect-[2/1] max-w-[440px] rounded-[16px] bg-foreground/[0.07]" aria-busy="true"></div>
	{:else}
		<p class="mt-8 text-[15px] text-foreground/60">A flow needs at least two songs.</p>
	{/if}
</div>

<style>
	:global(.flow-in) {
		-webkit-mask-image: linear-gradient(90deg, transparent, #000 34%);
		mask-image: linear-gradient(90deg, transparent, #000 34%);
	}
</style>
