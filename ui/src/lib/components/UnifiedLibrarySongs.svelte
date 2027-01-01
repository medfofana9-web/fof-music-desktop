<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { ShuffleIcon } from '@hugeicons/core-free-icons';
	import TransportGlyph from './TransportGlyph.svelte';
	import TrackFilter from './TrackFilter.svelte';
	import TrackRow from './TrackRow.svelte';
	import TrackRowSkeleton from './TrackRowSkeleton.svelte';
	import * as api from '$lib/api';
	import type { SongItem } from '$lib/api';
	import { auth, local, personal, scanLocal, playback, openPlayer, openAddToPlaylist, libraryLikeChanges,
		removeSongFromLibrary, songLibraryRemoval, toast } from '$lib/player.svelte';
	import { catalog, loadCatalog, invalidateCatalog } from '$lib/library-catalog.svelte';
	import { filterLibraryTracks } from '$lib/library-catalog';
	import { uniqueSongs } from '$lib/samesong';
	import { offlineSongs, refreshYt } from '$lib/fof/ytOffline.svelte';
	import { data } from '$lib/fof.svelte';
	import { platform } from '$lib/platform.svelte';
	import { t } from '$lib/i18n.svelte';
	import { matchesDeviceArtist, type DeviceArtist } from '$lib/device-artist';
	let { artist }: { artist?: DeviceArtist } = $props();

	type Sort = 'recent' | 'title' | 'artist';
	let sort = $state<Sort>('recent');
	let query = $state('');
	let shown = $state(100);
	const current = $derived(catalog.epoch === auth.epoch && catalog.signedIn === !!auth.account?.signedIn);
	const busy = $derived(!current || catalog.loading || (!catalog.ready && !catalog.failed.length));
	const failed = $derived(current && catalog.failed.length > 0);
	// Library records come first to retain their artist links and library actions.
	const distinct = $derived(uniqueSongs([
		...Object.values(libraryLikeChanges).reverse(),
		...(current ? catalog.rows : []),
		...offlineSongs(), ...local.songs, ...data.songs.filter(s => s.category === 'Music')
	].filter(s => !artist || matchesDeviceArtist(s, artist))));
	const sorted = $derived(sort === 'recent' ? distinct : [...distinct].sort((a, b) =>
		(sort === 'artist' ? a.artists : a.title).localeCompare(sort === 'artist' ? b.artists : b.title, undefined, { sensitivity: 'base', numeric: true })));
	const matches = $derived(filterLibraryTracks(sorted, query));
	const searching = $derived(!!query.trim());
	const letterOf = (s: SongItem) => {
		const c = (sort === 'artist' ? s.artists : s.title).trim().charAt(0).toUpperCase();
		return /[A-Z]/.test(c) ? c : '#';
	};
	const letters = $derived(sort === 'recent' || searching ? [] : [...new Set(matches.map(letterOf))]);

	const refresh = (force = false) => loadCatalog(auth.epoch, !!auth.account?.signedIn, personal.saved.filter(s => s.kind === 'playlist'), force);
	$effect(() => {
		catalog.revision;
		auth.epoch;
		auth.account?.signedIn;
		untrack(() => void refresh());
	});
	$effect(() => { query; sort; shown = 100; });
	onMount(() => {
		void Promise.all([refreshYt(), scanLocal()]);
		const resume = () => { if (document.visibilityState === 'visible') void refresh(); };
		window.addEventListener('focus', resume);
		window.addEventListener('online', resume);
		document.addEventListener('visibilitychange', resume);
		return () => {
			window.removeEventListener('focus', resume);
			window.removeEventListener('online', resume);
			document.removeEventListener('visibilitychange', resume);
		};
	});
	function jump(letter: string) {
		const i = matches.findIndex(s => letterOf(s) === letter);
		if (i < 0) return;
		shown = Math.max(shown, i + 100);
		requestAnimationFrame(() => document.querySelector(`[data-song-row="${i}"]`)?.scrollIntoView({ block: 'start' }));
	}
	function sentinel(node: HTMLElement) {
		const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) shown += 100; }, { rootMargin: '600px 0px' });
		io.observe(node);
		return () => io.disconnect();
	}
	async function remove(song: SongItem) {
		// Removing a like/save is not removing it from its playlists or downloads. Re-read instead
		// of deleting the union row, since another collection may still hold this recording.
		if (await removeSongFromLibrary(song)) invalidateCatalog();
	}
	function play(start: number | null, shuffle = false) {
		if (!sorted.length) return;
		openPlayer();
		// Never pass a continuation from one playlist to a mixed library queue.
		void api.playPlaylist(sorted, start, undefined, artist ? artist.name + ' • Your library' : 'Your songs', shuffle, undefined, shuffle ? false : undefined)
			.catch(() => toast.error('Playback could not start.'));
	}
</script>

<div class="mb-3">
	{#if !platform.isPhone && !artist}<h2 class="font-heading text-[30px] leading-tight font-bold tracking-[-0.02em]">{t('common.songs')}</h2>{/if}
	<p class="mt-0.5 text-[13px] text-muted-foreground" aria-live="polite">
		{searching ? `${matches.length.toLocaleString()} matching` : `${distinct.length.toLocaleString()} songs`}{busy ? ' so far · Checking playlists…' : failed ? ' · Some playlists could not be checked' : ''}
	</p>
	<div class="mt-4 grid {platform.isPhone ? '' : 'max-w-md'} grid-cols-2 gap-2.5">
		<button class="flex h-11 items-center justify-center gap-2 {platform.isPhone ? 'h-12! rounded-full bg-primary text-[16px]! text-primary-foreground' : 'rounded-xl bg-foreground/[0.07] text-[#fa2d48]'} text-[15px] font-semibold disabled:opacity-40 active:scale-[0.97]" disabled={!sorted.length || busy} onclick={() => play(null)}>
			<TransportGlyph kind="play" class="size-[15px]" /> {t('player.play')}
		</button>
		<button class="flex h-11 items-center justify-center gap-2 {platform.isPhone ? 'h-12! rounded-full bg-foreground/[0.1] text-[16px]!' : 'rounded-xl bg-foreground/[0.07] text-[#fa2d48]'} text-[15px] font-semibold disabled:opacity-40 active:scale-[0.97]" disabled={!sorted.length || busy} onclick={() => play(null, true)}>
			<HugeiconsIcon icon={ShuffleIcon} strokeWidth={2.2} class="size-[17px]" /> {t('player.shuffle')}
		</button>
	</div>
	<div class="mt-3 max-w-md"><TrackFilter bind:value={query} placeholder={t('common.search_your_songs')} /></div>
	<div class="mt-3 flex gap-2">
		{#each [['recent', 'Recently added'], ['title', 'Title'], ['artist', 'Artist']] as [k, label] (k)}
			<button onclick={() => (sort = k as Sort)} class="rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors {sort === k ? 'bg-foreground text-background' : 'bg-foreground/[0.07] text-foreground/80 hover:bg-foreground/[0.1]'}">{label}</button>
		{/each}
	</div>
</div>
{#if letters.length > 1}
	<nav aria-label="Jump to letter" class="fixed top-1/2 right-[max(2px,var(--safe-right,0px))] z-20 flex -translate-y-1/2 flex-col items-center">
		{#each letters as l (l)}<button onclick={() => jump(l)} class="px-1.5 text-[10.5px] leading-[15px] font-semibold text-[#fa2d48]">{l}</button>{/each}
	</nav>
{/if}
{#if matches.length}
	<div class="content-in">
		{#each matches.slice(0, shown) as song, i (song.video_id)}
			<div data-song-row={i} class="h-0 scroll-mt-24"></div>
			<TrackRow {song} index={i} lazy active={song.video_id === playback.now?.videoId} onplay={() => play(sorted.indexOf(song))}
				onAdd={() => openAddToPlaylist(song)} onRemove={songLibraryRemoval(song) ? () => remove(song) : undefined}
				removeLabel={t('library.remove_from_library')} />
		{/each}
	</div>
{:else if busy}
	<p role="status" class="text-sm text-muted-foreground">Checking saved songs and playlists…</p>
	{#if !searching}{#each Array(4) as _, i (i)}<TrackRowSkeleton />{/each}{/if}
{:else if failed}
	<p class="text-sm text-muted-foreground">Some of your library couldn't be checked. Retry to finish the search.</p>
{:else if searching}
	<p class="text-sm text-muted-foreground">No tracks match “{query.trim()}”.</p>
{:else}
	<p class="text-sm text-muted-foreground">{t('library.no_library_songs')}</p>
{/if}
{#if failed && !busy}
	<button class="mt-3 rounded-full border px-4 py-2 text-sm" onclick={() => refresh(true)}>{t('common.try_again')}</button>
{/if}
{#if shown < matches.length}<div {@attach sentinel}></div>{/if}
