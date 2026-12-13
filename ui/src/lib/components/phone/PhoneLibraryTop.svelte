<script lang="ts">
	// Library ▸ All on the phone. Every count comes from the stores the Mac's Library already
	// reads; nothing here fetches on its own.
	import { goto } from '$app/navigation';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		FavouriteIcon,
		Download04Icon,
		UserMultiple02Icon,
		ArrowRight01Icon,
		MusicNote01Icon,
		Playlist02Icon,
		MusicNoteSquare02Icon,
		BookOpen01Icon,
		DriveIcon
	} from '@hugeicons/core-free-icons';
	import { LIKED_MUSIC_ID, ON_REPEAT_ID, type BrowseItem } from '$lib/api';
	import { openItem } from '$lib/browse';
	import { openNewPlaylist } from '$lib/player.svelte';
	import { yt } from '$lib/fof/ytOffline.svelte';
	import { thumb } from '$lib/thumb';
	import { t } from '$lib/i18n.svelte';
	import LogoMark from '../LogoMark.svelte';
	import { tick } from './phone.svelte';
	import { platform } from '$lib/platform.svelte';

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
	// "Auto playlist • 1,204 songs" → "1,204 songs": the count is the useful half.
	const countOf = (i?: BrowseItem) => i?.subtitle?.split(/\s*[•·]\s*/).find((p) => /\d/.test(p)) ?? '';

	// Library ▸ All, as the iPhone's Music app lays it out: plain rows into each part of the library,
	// then what was added lately as a grid of covers.
	type Row = { label: string; sub: string; icon: typeof FavouriteIcon; go: () => void };
	const rowLists = $derived(playlists.filter((i) => !isLiked(i)));
	const downloaded = $derived(Object.keys(yt.done).length);
	const rows = $derived<Row[]>([
		{
			// Everything you like is downloaded, so this one list is your songs.
			label: t('library.songs_tab'),
			sub: countOf(liked),
			icon: MusicNote01Icon,
			go: () => onTab('songs')
		},
		{ label: t('library.playlists_tab'), sub: rowLists.length ? String(rowLists.length) : '', icon: Playlist02Icon, go: () => onTab('playlists') },
		{ label: t('library.artists_tab'), sub: artists.length ? String(artists.length) : '', icon: UserMultiple02Icon, go: () => onTab('artists') },
		{ label: t('library.albums_tab'), sub: albums.length ? String(albums.length) : '', icon: MusicNoteSquare02Icon, go: () => onTab('albums') },
		...(platform.isPhone || downloaded
			? [{
			label: 'Downloaded',
			sub: downloaded ? downloaded.toLocaleString() : yt.prefs.keepLibrary ? 'Downloading' : '',
			icon: Download04Icon,
			go: () => goto('/fof/downloads')
		}]
			: []),
		{ label: 'Quran, prayer and more', sub: '', icon: BookOpen01Icon, go: () => goto('/personal') },
		{ label: t('library.local_tab'), sub: '', icon: DriveIcon, go: () => onTab('local') }
	]);

	// Recently added: the library's own order, newest first, albums and playlists together.
	const recent = $derived.by(() => {
		const out: BrowseItem[] = [];
		const a = albums.slice(0, 6);
		const p = rowLists.filter((i) => i.id !== ON_REPEAT_ID).slice(0, 6);
		for (let i = 0; i < 6; i++) {
			if (a[i]) out.push(a[i]);
			if (p[i]) out.push(p[i]);
		}
		return out.slice(0, 10);
	});
</script>

<div class="phone-lib content-in">
	<!-- Shared by the Mac and the iPhone: the same rows and the same recently-added grid. -->
	<div class="lib-rows {platform.isPhone ? '' : 'max-w-2xl'}">
		{#each rows as row (row.label)}
			<button type="button" class="lib-row-btn" onclick={() => (tick(), row.go())}>
				<HugeiconsIcon icon={row.icon} strokeWidth={1.8} class="size-[22px] shrink-0 text-foreground/80" />
				<span class="lib-row-label">{row.label}</span>
				{#if row.sub}<span class="text-[15px] text-foreground/40 tabular-nums">{row.sub}</span>{/if}
				<HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} class="size-[17px] shrink-0 text-foreground/25" />
			</button>
		{/each}
	</div>

	<div class="lib-head">
		<h2>Recently added</h2>
		{#if platform.isPhone}
			<!-- The Mac has New Playlist at the top of the page already. -->
			<button type="button" class="text-[15px] text-foreground/50 active:opacity-50" onclick={() => (tick(), openNewPlaylist())}>{t('nav.new_playlist')}</button>
		{/if}
	</div>
	{#if recent.length}
		<div class="grid {platform.isPhone ? 'grid-cols-2 gap-x-4' : 'grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-x-5'} gap-y-5">
			{#each recent as item (item.kind + item.id)}
				<button type="button" class="lib-tile" onclick={() => openItem(item)}>
					<span class="lib-tile-cover {item.kind === 'artist' ? 'rounded-full' : ''}">
						{#if item.thumbnail}
							<img src={thumb(item.thumbnail, 400)} alt="" draggable="false" />
						{:else}
							<span class="flex h-full w-full items-center justify-center text-foreground/25"><LogoMark class="size-1/2" /></span>
						{/if}
					</span>
					<span class="lib-tile-title">{item.title}</span>
					{#if item.subtitle}<span class="lib-tile-sub">{item.subtitle}</span>{/if}
				</button>
			{/each}
		</div>
	{/if}
</div>

<style>
	.lib-rows {
		border-top: 0.5px solid color-mix(in oklab, var(--foreground) 14%, transparent);
	}
	.lib-row-btn {
		display: flex;
		width: 100%;
		align-items: center;
		gap: 14px;
		min-height: 50px;
		padding: 0 2px;
		border-bottom: 0.5px solid color-mix(in oklab, var(--foreground) 14%, transparent);
		-webkit-tap-highlight-color: transparent;
		transition: background-color 0.2s ease;
	}
	:global(html:not([data-phone])) .lib-row-btn {
		min-height: 44px;
		padding: 0 10px;
		border-radius: 0;
	}
	:global(html:not([data-phone])) .lib-row-btn:hover {
		background: color-mix(in oklab, var(--foreground) 6%, transparent);
	}
	:global(html:not([data-phone])) .lib-row-label {
		font-size: 15px;
	}
	.lib-row-btn:active {
		background: color-mix(in oklab, var(--foreground) 8%, transparent);
	}
	.lib-row-label {
		flex: 1;
		min-width: 0;
		text-align: left;
		font-size: 18px;
		letter-spacing: -0.02em;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.lib-head {
		display: flex;
		width: 100%;
		align-items: baseline;
		justify-content: space-between;
		margin: 30px 0 12px;
	}
	.lib-head h2 {
		font-size: 22px;
		font-weight: 700;
		letter-spacing: -0.025em;
	}
	.lib-tile {
		display: flex;
		min-width: 0;
		flex-direction: column;
		text-align: left;
		transition:
			transform 0.15s ease,
			opacity 0.15s ease;
	}
	.lib-tile:active {
		transform: scale(0.97);
		opacity: 0.7;
	}
	.lib-tile-cover {
		display: block;
		width: 100%;
		aspect-ratio: 1;
		border-radius: 10px;
		overflow: hidden;
		background: var(--muted);
		box-shadow: 0 8px 22px -14px rgb(0 0 0 / 0.7);
	}
	.lib-tile-cover img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.lib-tile-title {
		margin-top: 8px;
		font-size: 14px;
		line-height: 1.25;
		letter-spacing: -0.01em;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.lib-tile-sub {
		margin-top: 1px;
		font-size: 13px;
		line-height: 1.25;
		color: color-mix(in oklab, var(--foreground) 50%, transparent);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
