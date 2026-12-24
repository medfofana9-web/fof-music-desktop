<script lang="ts">
	// The top of Home. On the Mac only the two rows of what you played, wider (`wide`); on the iPhone: one thing to play, what you played lately, FOF's own corner, and
	// your artists. Everything else on Home is YouTube's shelves, below.
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Quran01Icon, Mosque01Icon, Mic01Icon, SleepingIcon } from '@hugeicons/core-free-icons';
	import type { BrowseItem } from '$lib/api';
	import { ON_REPEAT_ID } from '$lib/api';
	import { library, personal } from '$lib/player.svelte';
	import { freshen, recentItems, type RecentEntry } from '$lib/personal';
	import { openItem } from '$lib/browse';
	import Cover from './Cover.svelte';
	import { isDesigned, isLikedList } from '../DesignedCover.svelte';
	import FamiliarArtists from '../FamiliarArtists.svelte';

	let { recents = true, familiar = true, wide = false }: { recents?: boolean; familiar?: boolean; wide?: boolean } = $props();

	const played = $derived(
		recentItems(personal, 40)
			.filter((r) => r.kind !== 'artist')
			.map((r) => freshen(r, library.items))
	);
	// A new phone has played nothing yet: the library's own playlists stand in.
	const pool = $derived<(BrowseItem | RecentEntry)[]>([
		...played,
		...personal.picks.filter((p) => p.kind !== 'artist' && !played.some((r) => r.id === p.id)),
		...library.items.filter((i) => i.kind === 'playlist' && !played.some((r) => r.id === i.id) && !personal.picks.some((p) => p.id === i.id))
	]);
	const lead = $derived(pool.filter((i) => i.id !== ON_REPEAT_ID && !isLikedList(i.id)).slice(0, 4));
	const rest = $derived(pool.filter((i) => !lead.includes(i)).slice(0, 12));

	function why(i: BrowseItem | RecentEntry): string {
		const at = 'at' in i ? i.at : 0;
		if (!at) return 'From your library';
		const day = (t: number) => new Date(t).setHours(0, 0, 0, 0);
		const days = Math.round((day(Date.now()) - day(at)) / 864e5);
		return days <= 0 ? 'Played today' : days === 1 ? 'Played yesterday' : days < 8 ? 'Played this week' : 'Worth another listen';
	}

	const TILES = [
		{ href: '/fof/quran', label: 'Quran', icon: Quran01Icon, tile: '#16352b', ink: '#8fd6b4' },
		{ href: '/fof/prayers', label: 'Prayer', icon: Mosque01Icon, tile: '#3a2c14', ink: '#e9c27a' },
		{ href: '/fof/podcasts', label: 'Podcasts', icon: Mic01Icon, tile: '#3b1d2e', ink: '#f0a3c4' },
		{ href: '/fof/sleep', label: 'Sleep', icon: SleepingIcon, tile: '#1a2445', ink: '#9fb4f2' }
	];
</script>

{#if wide}
	{#if lead.length}
		<section>
			<div class="grid grid-cols-3 gap-5 xl:grid-cols-4">
				{#each lead as item, i (item.id)}
					<button type="button" class="wide min-w-0 cursor-pointer text-left {i === 3 ? 'hidden xl:block' : ''}" onclick={() => openItem(item)}>
						<Cover {item} size={600} class="aspect-[1/0.82] w-full rounded-2xl" />
						<span class="mt-2.5 block truncate text-sm text-muted-foreground">
							{isDesigned(item) ? why(item) : `${item.title} · ${why(item)}`}
						</span>
					</button>
				{/each}
			</div>
			{#if rest.length}
				<h2 class="mt-10 mb-4 font-heading text-xl font-semibold tracking-tight">Recently played</h2>
				<div class="grid grid-cols-6 gap-4 xl:grid-cols-8">
					{#each rest.slice(0, 8) as item, i (item.id)}
						<button type="button" class="wide min-w-0 cursor-pointer text-left {i > 5 ? 'hidden xl:block' : ''}" onclick={() => openItem(item)}>
							<Cover {item} class="aspect-square w-full rounded-xl" />
							{#if !isDesigned(item)}<span class="mt-2 block truncate text-[13px]">{item.title}</span>{/if}
						</button>
					{/each}
				</div>
			{/if}
		</section>
	{/if}
{:else}
<div class="content-in">
	{#if recents && lead.length}
		<div class="phone-rail gap-3 pt-3">
			{#each lead as item (item.id)}
				<button type="button" class="press w-[80vw] max-w-[360px] shrink-0 text-left" onclick={() => openItem(item)}>
					<Cover {item} size={600} class="aspect-[1/0.92] w-full rounded-[18px]" />
					<span class="mt-2.5 block truncate text-[15px] text-foreground/55">
						{isDesigned(item) ? why(item) : `${item.title} · ${why(item)}`}
					</span>
				</button>
			{/each}
		</div>
		{#if rest.length}
			<h2 class="phone-h2 mt-7">Recently played</h2>
			<div class="phone-rail gap-3">
				{#each rest as item (item.id)}
					<button type="button" class="press w-[37vw] max-w-[168px] shrink-0 text-left" onclick={() => openItem(item)}>
						<Cover {item} class="aspect-square w-full rounded-[12px]" />
						{#if !isDesigned(item)}<span class="mt-2 block truncate text-[14px]">{item.title}</span>{/if}
					</button>
				{/each}
			</div>
		{/if}
	{/if}

	<div class="mt-8 flex justify-between px-5">
		{#each TILES as tile (tile.href)}
			<a href={tile.href} class="press flex w-[66px] flex-col items-center gap-[7px]">
				<span class="tile flex size-[62px] items-center justify-center rounded-[18px]" style="--tile:{tile.tile};--ink:{tile.ink}">
					<HugeiconsIcon icon={tile.icon} class="size-[28px]" />
				</span>
				<span class="text-[12.5px] font-medium text-foreground/70">{tile.label}</span>
			</a>
		{/each}
	</div>

	{#if familiar}<div class="mt-8 mb-8 px-5 empty:hidden"><FamiliarArtists /></div>{/if}
</div>
{/if}

<style>
	.wide {
		transition: transform 0.2s cubic-bezier(0.2, 0, 0, 1), filter 0.2s ease;
	}
	.wide:hover {
		filter: brightness(1.1);
	}
	.wide:active {
		transform: scale(0.98);
	}
	.tile {
		background: color-mix(in oklab, var(--ink) 34%, white);
		color: color-mix(in oklab, var(--ink) 40%, var(--tile));
		box-shadow: inset 0 0 0 0.5px rgb(0 0 0 / 0.05);
	}
	:global(.dark) .tile {
		background: linear-gradient(180deg, rgb(255 255 255 / 0.06), rgb(255 255 255 / 0) 55%), var(--tile);
		color: var(--ink);
		box-shadow: inset 0 0 0 0.5px rgb(255 255 255 / 0.07);
	}
</style>
