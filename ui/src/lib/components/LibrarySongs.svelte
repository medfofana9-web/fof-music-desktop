<script lang="ts">
	// The Library page's Songs tab (and, with `uploads`, its Uploads tab): one flat list with a
	// Shuffle all over the whole thing (issue #73).
	//
	// `FEmusic_liked_videos` is YouTube's own Library ▸ Songs despite the name, and
	// `FEmusic_library_privately_owned_tracks` is Uploads ▸ Songs. Both browse like any other
	// playlist, so this reads them through `get_playlist` and the Rust side gains nothing.
	// What pins that: `library_songs_browse_returns_tracks` in crates/innertube/tests/live_smoke.rs.
	import { onDestroy, onMount } from 'svelte';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		ShuffleIcon
	} from '@hugeicons/core-free-icons';
	import TransportGlyph from './TransportGlyph.svelte';
	import { Button } from '$lib/components/ui/button';
	import TrackFilter, { filterTracks } from './TrackFilter.svelte';
	import TrackRow from './TrackRow.svelte';
	import TrackRowSkeleton from './TrackRowSkeleton.svelte';
	import ErrorState from './ErrorState.svelte';
	import * as api from '$lib/api';
	import type { SongItem } from '$lib/api';
	import { getCached, putCached, LIBRARY_SONGS_KEY } from '$lib/pagecache';
	import {
		openAddToPlaylist,
		openPlayer,
		playback,
		removeSongFromLibrary,
		songLibraryRemoval
	} from '$lib/player.svelte';
	import { t } from '$lib/i18n.svelte';
	import { platform } from '$lib/platform.svelte';

	// The same tab, pointed at a different browse id: Library ▸ Songs by default, or the tracks the
	// user uploaded to YouTube Music themselves. Both browse like a headerless playlist and page the
	// same way, so the only differences are the id and the words around it.
	// `limit` turns this into a preview (the Uploads ▸ All tab): the first few rows and a See all,
	// with no paging, so what sits below it on that page stays reachable.
	let {
		uploads = false,
		limit,
		onSeeAll
	}: { uploads?: boolean; limit?: number; onSeeAll?: () => void } = $props();
	const BROWSE_ID = $derived(uploads ? api.LIBRARY_UPLOADS_ID : api.LIBRARY_SONGS_ID);

	// Cached like every other browse page, so switching tabs (or leaving the Library and coming
	// back) paints the list instead of refetching it and losing every page you scrolled in.
	const KEY = $derived(uploads ? 'library:uploads' : LIBRARY_SONGS_KEY);
	type Cached = { items: SongItem[]; continuation?: string; phase?: 'liked' | 'saved' };

	// `$state.raw`, same reason as the playlist page: a deep proxy puts every read of every row
	// through a trap, and this list is as long as someone's library.
	let songs = $state.raw<SongItem[]>([]);
	let token = $state<string | undefined>(undefined);
	// Songs is one list (Dec 13 2026): everything you've liked, then anything saved to the library
	// that isn't liked, each song once. Liked Music opens here too. `phase` is which of the two the
	// pager is walking; Uploads stays its own list.
	let phase = $state<'liked' | 'saved'>('liked');
	// More to come: another page of the list being read, or the saved songs still to open after it.
	const incomplete = $derived(!!token || (!uploads && phase === 'liked'));
	type Sort = 'recent' | 'title' | 'artist';
	let sort = $state<Sort>('recent');
	let loading = $state(true);
	let error = $state<string | null>(null);
	let loadingMore = $state(false);
	let moreError = $state(false);

	// A library runs to thousands of songs and WebKitGTK does not enjoy thousands of rows, so render
	// a page at a time (same pager as the Local tab). Play all and Shuffle take every song either
	// way, loaded or not.
	// ponytail: a slice, not the windowing in `rows.ts` — that wants its own scroller and this tab
	// scrolls with the page. Swap it in if a big library drags on the way down.
	const PAGE = 100;
	let shown = $state(PAGE);

	// No debounce, unlike the playlist page's box: the walk a query kicks off is the same walk
	// whatever you typed, so delaying it only delays the answer, and one pass over a raw array of
	// a few thousand rows is well under a millisecond.
	let query = $state('');
	const filtering = $derived(!!query.trim());
	// The walk below starts when the box takes focus, not on the first keystroke, so it runs while
	// the query is still being typed (#316).
	let searchOpened = $state(false);
	// One row per song: the same song liked twice (the album track and its music video, or a
	// remaster) shows once, the first copy kept.
	const songKey = (s: SongItem) =>
		`${s.title.toLowerCase().replace(/\s*[([](official|music video|audio|lyric|lyrics|visualizer|remaster(ed)?)[^)\]]*[)\]]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()}|${s.artists.toLowerCase().split(/[,&]| feat/)[0].trim()}`;
	const unique = (list: SongItem[]) => {
		const seen = new Set<string>();
		return list.filter((s) => {
			const k = songKey(s);
			if (seen.has(k)) return false;
			seen.add(k);
			return true;
		});
	};
	const byKey = (s: SongItem) => (sort === 'artist' ? s.artists : s.title).trim().toLowerCase();
	const distinct = $derived(uploads ? songs : unique(songs));
	const sorted = $derived(
		sort === 'recent' ? distinct : [...distinct].sort((a, b) => byKey(a).localeCompare(byKey(b)))
	);
	const shownSongs = $derived(filterTracks(sorted, query));
	const letterOf = (s: SongItem) => {
		const c = byKey(s).charAt(0).toUpperCase();
		return /[A-Z]/.test(c) ? c : '#';
	};
	// The jump strip: one letter per run that exists in the list, in order.
	const letters = $derived(sort === 'recent' || filtering ? [] : [...new Set(shownSongs.map(letterOf))]);
	function jump(letter: string) {
		const i = shownSongs.findIndex((s) => letterOf(s) === letter);
		if (i < 0) return;
		if (shown <= i) shown = i + PAGE;
		requestAnimationFrame(() =>
			document.querySelector(`[data-song-row="${i}"]`)?.scrollIntoView({ block: 'start' })
		);
	}
	$effect(() => {
		query; // a narrower list starts from the first page again
		shown = PAGE;
	});

	const nowId = $derived(playback.now?.videoId);
	// No total: this browse carries no header, so the only number there is is "how many pages have
	// been scrolled in", which reads as 25+ on a library of thousands. Match counts are honest (the
	// filter walks every page), and say so while that walk is still running.
	const line = $derived(
		filtering
			? incomplete && !moreError
				? t('library.matching_songs_so_far', { count: shownSongs.length.toLocaleString() })
				: t('library.matching_songs', { count: shownSongs.length.toLocaleString() })
			: uploads
				? t('library.every_upload')
				: t('library.every_song_saved')
	);


	// The queue this tab builds. Not a `playFrom`: there is no page behind "the songs in your
	// library", so it has no business landing in recents or the sidebar's last-played order.
	const SOURCE = $derived(uploads ? 'Your uploads' : 'Your songs');

	onMount(() => {
		const cached = getCached<Cached>(KEY);
		if (cached) {
			songs = cached.items;
			token = cached.continuation;
			phase = cached.phase ?? 'liked';
			loading = false;
			return;
		}
		load();
	});

	function cache() {
		putCached(KEY, { items: songs, continuation: token, phase } satisfies Cached);
	}

	async function load() {
		loading = true;
		error = null;
		moreError = false;
		try {
			phase = 'liked';
			const page = await api.getPlaylist(uploads ? BROWSE_ID : api.LIKED_MUSIC_ID);
			songs = page.items;
			token = page.continuation;
			visited.clear();
			// The liked songs are in; the saved ones failing to open is a retry, not an error page.
			if (!uploads && !token) await savedTail().catch(() => (moreError = true));
			cache();
		} catch (e) {
			error = String(e);
		} finally {
			loading = false;
		}
	}

	// One request at a time, shared: the pager and the filter walk below both ask for "the next
	// page", and a walk that started while the sentinel's fetch was in flight would otherwise see
	// no new rows land and give up with pages still unread.
	// Liked has run out: open the library's saved songs and keep only the ones not already here.
	async function savedTail() {
		const page = await api.getPlaylist(api.LIBRARY_SONGS_ID);
		// Only once it has answered: a failure leaves `phase` where it was, so Try again opens it.
		phase = 'saved';
		visited.clear();
		const have = new Set(songs.map((s) => s.video_id));
		songs = [...songs, ...page.items.filter((s) => !have.has(s.video_id))];
		token = page.continuation;
	}

	// Pages already read, so a list that hands the same token out twice ends instead of looping.
	const visited = new Set<string>();
	let inflight: Promise<void> | null = null;
	function loadMore(): Promise<void> {
		if (loading || error || moreError || !incomplete) return Promise.resolve();
		inflight ??= fetchMore().finally(() => (inflight = null));
		return inflight;
	}

	async function fetchMore() {
		loadingMore = true;
		try {
			// Until something new lands: a page can hold only songs already here (most saved songs are
			// liked ones too) or none at all, and still have more behind it.
			const before = songs.length;
			do {
				const t = token;
				if (t) {
					const more = await api.getPlaylistMore(t);
					if (token !== t) return; // reloaded under us
					visited.add(t);
					const have = new Set(songs.map((s) => s.video_id));
					songs = [...songs, ...more.items.filter((s) => !have.has(s.video_id))];
					token = more.continuation && !visited.has(more.continuation) ? more.continuation : undefined;
				}
				if (!token && !uploads && phase === 'liked') await savedTail();
			} while (token && songs.length === before);
			cache();
		} catch {
			// Stop auto-loading and offer a retry, rather than spinning on a sentinel in view.
			moreError = true;
		} finally {
			loadingMore = false;
		}
	}

	// A filter can only match rows that have arrived, and a narrowed list never pushes the sentinel
	// back into view, so nothing else would ever fetch the rest: search has to cover the library,
	// not the pages scrolled so far. One walk at a time (`walking` is deliberately not `$state` —
	// it guards the effect, it shouldn't re-run it).
	let walking = false;
	let gone = false;
	onDestroy(() => (gone = true));
	$effect(() => {
		if ((!filtering && !searchOpened && sort === 'recent') || loading || !incomplete || moreError || walking) return;
		walking = true;
		(async () => {
			// Every pass reads a page it has not read before, reaches the end, or sets `moreError`.
			while (incomplete && !moreError && !gone) await loadMore();
			walking = false;
		})();
	});

	function grow() {
		shown += PAGE;
		// Grown past what has arrived: pull the next page in behind it.
		if (shown > songs.length) loadMore();
	}

	// One page per approach to the bottom: the observer only fires as the sentinel enters view, and
	// the rows that land push it back out.
	function sentinel(node: HTMLElement) {
		const io = new IntersectionObserver(([e]) => e.isIntersecting && grow(), {
			rootMargin: '600px 0px'
		});
		io.observe(node);
		return () => io.disconnect();
	}

	// The whole library, never the filtered view: a filter finds a song, it doesn't decide what
	// plays after it. The pages that haven't arrived ride along as the token, which the backend
	// walks into the queue behind what's playing (mixing them into the unplayed tail on shuffle),
	// so Shuffle all is a shuffle of the library and not of the first 25 songs.
	// Only where there is a way out: YouTube sends no menu for a song that is in this list because
	// its album is saved, and the album is what holds it. The Uploads tab is a different list
	// entirely, and removing from it would be deleting the upload.
	const removable = (song: SongItem) => !uploads && !!songLibraryRemoval(song);

	// Drop the row on success only, and write the shortened list back to the page cache: coming
	// back to the tab paints from there, and a row that is gone from YouTube must not reappear.
	async function remove(song: SongItem) {
		if (!(await removeSongFromLibrary(song))) return;
		songs = songs.filter((s) => s !== song);
		cache();
	}

	function play(start: number | null, shuffle = false) {
		if (!songs.length) return;
		openPlayer();
		// Only the newest-first order has the rest of the list behind it as pages; a sorted view is
		// already the whole list.
		api.playPlaylist(sorted, start, undefined, SOURCE, shuffle, sort === 'recent' ? token : undefined);
	}
</script>

{#if loading}
	<div class="mb-4 h-36 animate-pulse rounded-2xl border bg-card/40"></div>
	{#each Array(8) as _, i (i)}
		<TrackRowSkeleton />
	{/each}
{:else if error}
	<ErrorState message={error} onRetry={load} />
{:else}
	<!-- Songs, laid out the way Apple Music lays out a library list: the name, how many, two big
	     buttons, a search field and the order. No banner, no mosaic: the songs are the page. -->
	<div class="mb-3">
		{#if !platform.isPhone || uploads}<h2 class="font-heading text-[30px] leading-tight font-bold tracking-[-0.02em]">
			{uploads ? t('library.uploads_tab') : t('common.songs')}
		</h2>{/if}
		<p class="mt-0.5 text-[13px] text-muted-foreground">
			{filtering ? line : incomplete ? (uploads ? t('library.every_upload') : 'Every song you like or save') : `${distinct.length.toLocaleString()} songs`}
		</p>
		<div class="mt-4 grid {platform.isPhone ? '' : 'max-w-md'} grid-cols-2 gap-2.5">
			<button
				class="flex h-11 items-center justify-center gap-2 {platform.isPhone ? 'h-12! rounded-full bg-primary text-[16px]! text-primary-foreground' : 'rounded-xl bg-foreground/[0.07] text-[#fa2d48]'} text-[15px] font-semibold transition-[transform,opacity] duration-150 active:scale-[0.97] active:opacity-70 disabled:opacity-40 hover:bg-foreground/[0.1]"
				disabled={!songs.length}
				onclick={() => play(null)}
			>
				<TransportGlyph kind="play" class="size-[15px]" /> {t('player.play')}
			</button>
			<button
				class="flex h-11 items-center justify-center gap-2 {platform.isPhone ? 'h-12! rounded-full bg-foreground/[0.1] text-[16px]!' : 'rounded-xl bg-foreground/[0.07] text-[#fa2d48]'} text-[15px] font-semibold transition-[transform,opacity] duration-150 active:scale-[0.97] active:opacity-70 disabled:opacity-40 hover:bg-foreground/[0.1]"
				disabled={!songs.length}
				onclick={() => play(null, true)}
			>
				<HugeiconsIcon icon={ShuffleIcon} strokeWidth={2.2} class="size-[17px]" /> {t('player.shuffle')}
			</button>
		</div>
		<div class="mt-3 max-w-md">
			<TrackFilter
				bind:value={query}
				placeholder={t('common.search_your_songs')}
				onfocus={() => (searchOpened = true)}
			/>
		</div>
		<div class="mt-3 flex gap-2">
			{#each [['recent', 'Recently added'], ['title', 'Title'], ['artist', 'Artist']] as [k, label] (k)}
				<button
					onclick={() => ((sort = k as Sort), (shown = PAGE))}
					class="rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors {sort === k
						? 'bg-foreground text-background'
						: 'bg-foreground/[0.07] text-foreground/80 hover:bg-foreground/[0.1]'}"
				>
					{label}
				</button>
			{/each}
		</div>
	</div>

	{#if letters.length > 1}
		<!-- A–Z, down the right edge, while the list is in name order. -->
		<nav
			aria-label="Jump to letter"
			class="fixed top-1/2 right-[max(2px,var(--safe-right,0px))] z-20 flex -translate-y-1/2 flex-col items-center"
		>
			{#each letters as l (l)}
				<button onclick={() => jump(l)} class="px-1.5 text-[10.5px] leading-[15px] font-semibold text-[#fa2d48]">{l}</button>
			{/each}
		</nav>
	{/if}

	{#if shownSongs.length}
		<div class="content-in">
			<!-- Keyed on the id *and* the position: nothing stops the same song sitting in a library
			     twice, and a repeated key is a crash. -->
			{#each shownSongs.slice(0, limit ?? shown) as song, i (song.video_id + i)}
				<div data-song-row={i} class="h-0 scroll-mt-24"></div>
				<TrackRow
					{song}
					index={i}
					hideHeart={!uploads}
					lazy
					active={song.video_id === nowId}
					inLibraryList={!uploads}
					onplay={() => play(sorted.indexOf(song))}
					onAdd={() => openAddToPlaylist(song)}
					onRemove={removable(song) ? () => remove(song) : undefined}
					removeLabel={t('library.remove_from_library')}
				/>
			{/each}
		</div>
	{:else if filtering}
		<p class="text-sm text-muted-foreground">
			{t('library.no_tracks_match_loading', {
				query: query.trim(),
				loading: incomplete && !moreError ? t('library.still_loading') : ''
			})}
		</p>
	{:else}
		<p class="text-sm text-muted-foreground">
			{uploads ? t('library.no_uploads') : t('library.no_library_songs')}
		</p>
	{/if}

	{#if limit}
		{#if shownSongs.length > limit}
			<Button variant="outline" size="sm" class="mt-2 rounded-full" onclick={onSeeAll}>
				{t('common.see_all')}
			</Button>
		{/if}
	{:else if moreError}
		<div class="p-3 text-center">
			<Button variant="outline" size="sm" onclick={() => ((moreError = false), loadMore())}>
				{loadingMore ? t('common.loading') : t('common.try_again')}
			</Button>
		</div>
	{:else if shown < shownSongs.length || incomplete}
		<div aria-busy={loadingMore}>
			<div {@attach sentinel}></div>
			{#if loadingMore}
				{#each Array(4) as _, i (i)}
					<TrackRowSkeleton />
				{/each}
			{/if}
		</div>
	{/if}
{/if}
