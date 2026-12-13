<script lang="ts">
	// Library ▸ All on the phone. LiMusic for Android's layout (pinned collections, then a row of
	// playlists led by "New playlist", then what was added lately), drawn as iOS draws it: grouped
	// cards, plain press states, no ripples. Every count comes from the stores the Mac's Library
	// already reads; nothing here fetches on its own.
	import { goto } from '$app/navigation';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		FavouriteIcon,
		Download04Icon,
		ListRestartIcon,
		UserMultiple02Icon,
		Add01Icon,
		ArrowRight01Icon
	} from '@hugeicons/core-free-icons';
	import { LIKED_MUSIC_ID, ON_REPEAT_ID, type BrowseItem } from '$lib/api';
	import { openItem } from '$lib/browse';
	import { openNewPlaylist } from '$lib/player.svelte';
	import { yt } from '$lib/fof/ytOffline.svelte';
	import { thumb } from '$lib/thumb';
	import { t } from '$lib/i18n.svelte';
	import LogoMark from '../LogoMark.svelte';
	import { tick } from './phone.svelte';

	let {
		playlists,
		albums,
		artists,
		onTab
	}: {
		playlists: BrowseItem[];
		albums: BrowseItem[];
		artists: BrowseItem[];
		onTab: (tab: string) => void;
	} = $props();

	const isLiked = (i: BrowseItem) => i.id === LIKED_MUSIC_ID || i.id === 'LM';
	const liked = $derived(playlists.find(isLiked));
	const onRepeat = $derived(playlists.find((i) => i.id === ON_REPEAT_ID));
	// "Auto playlist • 1,204 songs" → "1,204 songs": the count is the useful half.
	const countOf = (i?: BrowseItem) => i?.subtitle?.split(/\s*[•·]\s*/).find((p) => /\d/.test(p)) ?? '';

	type Pin = { label: string; sub: string; icon: typeof FavouriteIcon; art?: string; go: () => void };
	const pins = $derived<Pin[]>([
		{
			label: 'Liked songs',
			sub: countOf(liked),
			icon: FavouriteIcon,
			art: liked?.thumbnail,
			go: () => (liked ? openItem(liked) : goto('/playlist/' + LIKED_MUSIC_ID))
		},
		{
			// LiMusic's Downloads card: where "Keep library downloaded" lives. Personal has its own tab.
			label: 'Downloads',
			sub: Object.keys(yt.done).length
				? `${Object.keys(yt.done).length.toLocaleString()} songs`
				: yt.prefs.keepLibrary
					? 'Downloading your library'
					: 'Keep music offline',
			icon: Download04Icon,
			go: () => goto('/fof/downloads')
		},
		{
			label: 'On Repeat',
			sub: onRepeat ? countOf(onRepeat) || 'Most played' : 'Most played',
			icon: ListRestartIcon,
			art: onRepeat?.thumbnail,
			go: () => (onRepeat ? openItem(onRepeat) : goto('/playlist/' + ON_REPEAT_ID))
		},
		{
			label: t('library.artists_tab'),
			sub: artists.length ? `${artists.length.toLocaleString()} artists` : '',
			icon: UserMultiple02Icon,
			art: artists[0]?.thumbnail,
			go: () => onTab('artists')
		}
	]);

	// The row: your own playlists (pinned ones are already above).
	const rowLists = $derived(playlists.filter((i) => !isLiked(i) && i.id !== ON_REPEAT_ID));
	// Recently added: the library's own order, newest first, albums and playlists together.
	const recent = $derived.by(() => {
		const out: BrowseItem[] = [];
		const a = albums.slice(0, 6);
		const p = rowLists.slice(0, 6);
		for (let i = 0; i < 6; i++) {
			if (a[i]) out.push(a[i]);
			if (p[i]) out.push(p[i]);
		}
		return out.slice(0, 8);
	});
</script>

<div class="phone-lib content-in">
	<div class="grid grid-cols-2 gap-2.5">
		{#each pins as pin (pin.label)}
			<button type="button" class="lib-pin" onclick={() => (tick(), pin.go())}>
				{#if pin.art}
					<img src={thumb(pin.art, 160)} alt="" class="lib-pin-art" draggable="false" />
				{/if}
				<span class="lib-pin-icon"><HugeiconsIcon icon={pin.icon} strokeWidth={1.9} class="size-[19px]" /></span>
				<span class="relative min-w-0 text-left">
					<span class="block truncate text-[15px] leading-tight font-semibold">{pin.label}</span>
					{#if pin.sub}<span class="mt-0.5 block truncate text-[12.5px] leading-tight text-foreground/55">{pin.sub}</span>{/if}
				</span>
			</button>
		{/each}
	</div>

	<button type="button" class="lib-head" onclick={() => onTab('playlists')}>
		<h2>{t('library.playlists_tab')}</h2>
		<span class="flex items-center text-[15px] text-foreground/50">
			{rowLists.length || ''}<HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} class="size-[18px]" />
		</span>
	</button>
	<div class="lib-row no-scrollbar">
		<button type="button" class="lib-tile" onclick={() => (tick(), openNewPlaylist())}>
			<span class="lib-tile-cover lib-new"><HugeiconsIcon icon={Add01Icon} strokeWidth={1.8} class="size-9" /></span>
			<span class="lib-tile-title">{t('nav.new_playlist')}</span>
		</button>
		{#each rowLists.slice(0, 20) as item (item.id)}
			<button type="button" class="lib-tile" onclick={() => openItem(item)}>
				<span class="lib-tile-cover">
					{#if item.thumbnail}
						<img src={thumb(item.thumbnail, 300)} alt="" draggable="false" />
					{:else}
						<span class="flex h-full w-full items-center justify-center text-foreground/25"><LogoMark class="size-1/2" /></span>
					{/if}
				</span>
				<span class="lib-tile-title">{item.title}</span>
				{#if item.subtitle}<span class="lib-tile-sub">{item.subtitle}</span>{/if}
			</button>
		{/each}
	</div>

	{#if recent.length}
		<div class="lib-head"><h2>Recently added</h2></div>
		<div class="flex flex-col">
			{#each recent as item (item.kind + item.id)}
				<button type="button" class="lib-recent" onclick={() => openItem(item)}>
					<span class="size-[52px] shrink-0 overflow-hidden rounded-[8px] bg-muted">
						{#if item.thumbnail}<img src={thumb(item.thumbnail, 160)} alt="" class="h-full w-full object-cover" draggable="false" />{/if}
					</span>
					<span class="min-w-0 flex-1 text-left">
						<span class="block truncate text-[15.5px] leading-tight">{item.title}</span>
						<span class="mt-1 block truncate text-[13px] leading-tight text-foreground/55">{item.subtitle ?? ''}</span>
					</span>
				</button>
			{/each}
		</div>
	{/if}
</div>

<style>
	.lib-pin {
		position: relative;
		display: flex;
		align-items: center;
		gap: 10px;
		height: 64px;
		padding: 0 12px;
		border-radius: 14px;
		overflow: hidden;
		background: color-mix(in oklab, var(--foreground) 7%, transparent);
		transition:
			transform 0.15s ease,
			opacity 0.15s ease;
		-webkit-tap-highlight-color: transparent;
	}
	.lib-pin:active,
	.lib-tile:active,
	.lib-recent:active {
		transform: scale(0.97);
		opacity: 0.7;
	}
	/* The collection's own artwork, faded in from the right edge, as LiMusic's pinned cards do. */
	.lib-pin-art {
		position: absolute;
		inset: 0 0 0 auto;
		width: 58%;
		height: 100%;
		object-fit: cover;
		opacity: 0.38;
		mask-image: linear-gradient(to right, transparent, #000 85%);
		-webkit-mask-image: linear-gradient(to right, transparent, #000 85%);
		pointer-events: none;
	}
	.lib-pin-icon {
		position: relative;
		display: flex;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		width: 34px;
		height: 34px;
		border-radius: 999px;
		color: var(--primary);
		background: color-mix(in oklab, var(--primary) 18%, transparent);
	}
	.lib-head {
		display: flex;
		width: 100%;
		align-items: center;
		justify-content: space-between;
		margin: 26px 0 10px;
	}
	.lib-head h2 {
		font-family: var(--font-heading);
		font-size: 22px;
		font-weight: 700;
		letter-spacing: -0.01em;
	}
	.lib-row {
		display: flex;
		gap: 12px;
		margin: 0 -16px;
		padding: 0 16px;
		overflow-x: auto;
		scroll-snap-type: x mandatory;
		scroll-padding: 0 16px;
	}
	.lib-tile {
		display: flex;
		flex-direction: column;
		width: 136px;
		flex-shrink: 0;
		text-align: left;
		scroll-snap-align: start;
		transition:
			transform 0.15s ease,
			opacity 0.15s ease;
	}
	.lib-tile-cover {
		display: block;
		width: 136px;
		height: 136px;
		border-radius: 10px;
		overflow: hidden;
		background: var(--muted);
	}
	.lib-tile-cover img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.lib-new {
		display: flex;
		align-items: center;
		justify-content: center;
		color: var(--primary);
		background: color-mix(in oklab, var(--foreground) 7%, transparent);
	}
	.lib-tile-title {
		margin-top: 7px;
		font-size: 14px;
		line-height: 1.2;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.lib-tile-sub {
		margin-top: 2px;
		font-size: 12.5px;
		line-height: 1.2;
		color: color-mix(in oklab, var(--foreground) 55%, transparent);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.lib-recent {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 6px 0;
		transition:
			transform 0.15s ease,
			opacity 0.15s ease;
	}
	.no-scrollbar {
		scrollbar-width: none;
	}
	.no-scrollbar::-webkit-scrollbar {
		display: none;
	}
</style>
