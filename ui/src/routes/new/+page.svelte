<script lang="ts">
	// New From Your Artists: the newest record large, the rest in rows, each with the playlist it fits.
	import { onMount } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { goto } from '$app/navigation';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { PlayIcon, Tick02Icon } from '@hugeicons/core-free-icons';
	import type { BrowseItem } from '$lib/api';
	import { hrefFor } from '$lib/browse';
	import { newness, type Release } from '$lib/releases';
	import { detail, lookForReleases, releases, type Detail } from '$lib/releases.svelte';
	import { addSongsToPlaylist, openAddManyToPlaylist, playback, playFrom, savedIn, toast, ui } from '$lib/player.svelte';
	import { platform } from '$lib/platform.svelte';
	import { thumb } from '$lib/thumb';

	const now = Date.now();
	onMount(() => void lookForReleases());

	const list = $derived(releases.list.slice(0, 40));
	const lead = $derived(list[0]);
	const fresh = $derived(list.slice(1).filter((r) => r.found));
	const rest = $derived(list.slice(1).filter((r) => !r.found));
	const news = $derived(list.filter((r) => r.found && now - r.found < 7 * 864e5).length);

	// The songs and the best playlist of each, asked for as its row comes into view.
	const info = new SvelteMap<string, Detail>();
	const asked = new Set<string>();
	function ask(r: Release) {
		if (asked.has(r.item.id)) return;
		asked.add(r.item.id);
		detail(r.item as BrowseItem).then(
			(d) => info.set(r.item.id, d),
			() => asked.delete(r.item.id)
		);
	}
	$effect(() => {
		if (lead) ask(lead);
	});
	function watch(r: Release) {
		return (node: HTMLElement) => {
			const io = new IntersectionObserver(([e]) => e.isIntersecting && (ask(r), io.disconnect()), { rootMargin: '200px' });
			io.observe(node);
			return () => io.disconnect();
		};
	}

	let opening = $state('');
	async function play(r: Release) {
		if (opening) return;
		opening = r.item.id;
		try {
			const d = await detail(r.item as BrowseItem);
			playFrom(r.item as BrowseItem, d.songs, null, d.page.playlistId, false, d.page.continuation);
		} catch (e) {
			toast.error(String(e));
		} finally {
			opening = '';
		}
	}

	let adding = $state('');
	const inside = (d: Detail | undefined) => !!d?.fit && d.songs.every((s) => savedIn.map[s.video_id]?.includes(d.fit!.playlist.id));
	async function add(r: Release) {
		const d = info.get(r.item.id);
		if (!d) return;
		if (!d.fit) return openAddManyToPlaylist(d.songs);
		if (ui.addPending) return;
		adding = r.item.id;
		await addSongsToPlaylist(d.fit.playlist, d.songs);
		adding = '';
	}
	const kind = (r: Release) => {
		const n = newness(r, now);
		return `${n ? `${n} · ` : ''}${r.type}`;
	};
</script>

{#snippet row(r: Release, i: number)}
	{@const d = info.get(r.item.id)}
	{@const on = inside(d)}
	<div class="flex items-center gap-3 py-2.5 {i ? 'border-t border-foreground/[0.08]' : ''}" {@attach watch(r)}>
		<button type="button" class="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left" onclick={() => play(r)} aria-label="Play {r.item.title} by {r.artist.name}">
			<img src={thumb(r.item.thumbnail, 200)} alt="" loading="lazy" class="size-16 shrink-0 rounded-[11px] bg-foreground/[0.07] object-cover {opening === r.item.id ? 'opacity-50' : ''}" />
			<span class="min-w-0 flex-1">
				<span class="block truncate text-[16px] leading-tight font-semibold tracking-[-0.01em] {playback.now?.videoId && d?.songs.some((s) => s.video_id === playback.now?.videoId) ? 'text-primary' : ''}">{r.item.title}</span>
				<span class="mt-[3px] block truncate text-[14px] leading-tight text-foreground/60">{r.artist.name} · {r.type}</span>
				<!-- Its place is held, so nothing moves when the answer comes. -->
				<span class="mt-[3px] block h-[19px] truncate text-[13px] leading-[19px] font-medium text-foreground/85">{d?.fit ? `Fits ${d.fit.playlist.title}` : ''}</span>
			</span>
		</button>
		<button
			type="button"
			class="press grid h-[34px] min-w-[64px] shrink-0 cursor-pointer place-items-center rounded-full px-3.5 text-[14px] font-semibold {on ? 'bg-foreground text-background' : 'bg-foreground/[0.12]'} {d ? '' : 'opacity-40'}"
			disabled={!d || on || adding === r.item.id}
			onclick={() => add(r)}
			aria-label={d?.fit ? `Add ${r.item.title} to ${d.fit.playlist.title}` : `Add ${r.item.title} to a playlist`}
		>
			{#if on}<HugeiconsIcon icon={Tick02Icon} strokeWidth={2.6} class="size-[18px]" />{:else}<span class={adding === r.item.id ? 'opacity-35' : ''}>Add</span>{/if}
		</button>
	</div>
{/snippet}

<div class="mx-auto w-full max-w-[720px] {platform.isPhone ? 'px-5 pt-1 pb-6' : 'p-8 pb-16'}">
	<h1 class="font-heading text-[30px] leading-[1.1] font-bold tracking-[-0.028em]">New from your artists</h1>
	<p class="mt-1.5 mb-4 text-[15px] text-foreground/60">{news ? `${news} new this week` : lead ? 'The latest from the artists you play' : releases.looking || !releases.at ? 'Checking the artists you play' : 'Nothing new right now'}</p>

	{#if lead}
		{@const d = info.get(lead.item.id)}
		{@const on = inside(d)}
		<div class="relative aspect-square w-full overflow-hidden rounded-[24px] bg-foreground/[0.07] sm:aspect-[16/10]">
			<button type="button" class="absolute inset-0 cursor-pointer" onclick={() => goto(hrefFor(lead.item as BrowseItem))} aria-label="Open {lead.item.title}">
				<img src={thumb(lead.item.thumbnail, 720)} alt="" class="size-full object-cover" />
				<span class="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 via-45% to-transparent to-70%"></span>
			</button>
			<div class="pointer-events-none absolute inset-x-5 bottom-5 text-white">
				<p class="text-[13px] font-semibold text-white/80">{kind(lead)}</p>
				<p class="mt-1 line-clamp-2 text-[25px] leading-[1.12] font-bold tracking-[-0.024em]">{lead.item.title}</p>
				<p class="mt-1 truncate text-[15px] text-white/75">{lead.artist.name}</p>
				<div class="pointer-events-auto mt-3.5 flex gap-2.5">
					<button type="button" class="press flex h-[42px] shrink-0 cursor-pointer items-center gap-2 rounded-full bg-white px-5 text-[15px] font-semibold text-black" onclick={() => play(lead)} disabled={opening === lead.item.id}>
						<HugeiconsIcon icon={PlayIcon} class="size-[18px] fill-current" />Play
					</button>
					<button type="button" class="press h-[42px] min-w-0 cursor-pointer truncate rounded-full bg-white/20 px-[18px] text-[15px] font-semibold text-white disabled:opacity-60" onclick={() => add(lead)} disabled={!d || on || !!adding}>
						{on ? `In ${d!.fit!.playlist.title}` : d?.fit ? `Add to ${d.fit.playlist.title}` : 'Add to a playlist'}
					</button>
				</div>
			</div>
		</div>
	{:else if releases.looking || !releases.at}
		<div class="aspect-square w-full rounded-[24px] bg-foreground/[0.07] sm:aspect-[16/10]" aria-busy="true"></div>
	{:else}
		<p class="mt-8 text-[15px] leading-relaxed text-foreground/60">When an artist you play puts something out, it shows up here.</p>
	{/if}

	{#if fresh.length}
		<div class="mt-4">{#each fresh as r, i (r.item.id)}{@render row(r, i)}{/each}</div>
	{/if}
	{#if rest.length}
		<h2 class="mt-8 mb-1 text-[22px] leading-tight font-bold tracking-[-0.022em]">Out this year</h2>
		{#each rest as r, i (r.item.id)}{@render row(r, i)}{/each}
	{/if}
</div>
