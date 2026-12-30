<script module lang="ts">
	// Survive remounts (module scope), so coming back to /search, from a result you clicked or from
	// the sidebar, shows the last search on the tab it was on instead of a blank page. The results
	// themselves come back from the page cache, so the rerun paints instantly and just revalidates.
	type Cat = 'all' | 'songs' | 'videos' | 'albums' | 'artists' | 'playlists';
	let lastQuery = '';
	let lastCat: Cat = 'all';
</script>

<script lang="ts">
	import { platform } from '$lib/platform.svelte';
	import { onMount, untrack } from 'svelte';
	import { page } from '$app/state';
	import { afterNavigate, goto } from '$app/navigation';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		Cancel01Icon,
		Clock01Icon,
		GuitarIcon,
		MusicNote01Icon,
		Search01Icon,
		SmileIcon,
		SparklesIcon,
		StarAward02Icon,
		Video01Icon,
		AudioWave01Icon,
		Radio01Icon
	} from '@hugeicons/core-free-icons';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import ErrorState from '$lib/components/ErrorState.svelte';
	import MediaCard from '$lib/components/MediaCard.svelte';
	import MediaCardSkeleton from '$lib/components/MediaCardSkeleton.svelte';
	import SearchSuggest from '$lib/components/SearchSuggest.svelte';
	import ListenView from '$lib/components/ListenView.svelte';
	import { forgetFind, listen, playFind, radioFind, startListening } from '$lib/listen.svelte';
	import SectionHeading from '$lib/components/SectionHeading.svelte';
	import Shelf from '$lib/components/Shelf.svelte';
	import TopResult from '$lib/components/TopResult.svelte';
	import { haveIt } from '$lib/have.svelte';
	import TrackRow from '$lib/components/TrackRow.svelte';
	import TrackRowSkeleton from '$lib/components/TrackRowSkeleton.svelte';
	import TrackSelectionBar from '$lib/components/TrackSelectionBar.svelte';
	import TrackSelectButton from '$lib/components/TrackSelectButton.svelte';
	import { trackSelection, type TrackSelection } from '$lib/selection.svelte';
	import * as api from '$lib/api';
	import type { BrowseItem, Mood, MoodSection, SearchResults, SongItem } from '$lib/api';
	import { getCached, putCached } from '$lib/pagecache';
	import {
		auth,
		clearSearches,
		forgetSearch,
		noteSearch,
		openAddToPlaylist,
		personal,
		playSong,
		playback
	} from '$lib/player.svelte';
	import { ranked, relevance } from '$lib/matches.js';
	import { asSong } from '$lib/browse';
	import { appIcon } from '$lib/appicon.svelte';
	import { thumb } from '$lib/thumb';
	import { currentLocale, t } from '$lib/i18n.svelte';

	import SearchLive from '$lib/components/phone/SearchLive.svelte';
	type Cached = { res: SearchResults; songs: SongItem[]; videos: SongItem[] };
	type CardCat = 'albums' | 'artists' | 'playlists';

	let query = $state(lastQuery);
	let res = $state<SearchResults | null>(null);
	let songs = $state<SongItem[]>([]);
	let videos = $state<SongItem[]>([]);
	let searched = $state('');
	let searching = $state(false);
	let error = $state<string | null>(null);
	let cat = $state<Cat>(lastCat);
	// "Liked only" (Dec 13 2026): narrows the song results to what is already in Liked Music.
	let likedOnly = $state(false);

	// The query of the most recent runSearch call, so an older in-flight one can't clobber it.
	let latest = '';
	// The query this page itself just put in the address: the field already holds it, or something
	// typed since, so arriving there must not write over the field.
	let submitted: string | null = null;

	async function runSearch(q: string) {
		if (!q.trim()) return;
		latest = q;
		lastQuery = q;
		noteSearch(q);
		const key = `search-v2:${q}`;
		const hit = getCached<Cached>(key);
		if (hit) {
			res = hit.res;
			songs = hit.songs;
			videos = hit.videos;
			searched = q;
			searching = false;
		} else {
			searching = true;
		}
		error = null;
		try {
			const [mixed, tracks, clips] = await Promise.allSettled([
				api.searchAll(q, true), api.search(q, false), api.searchVideos(q)
			]);
			if (latest !== q) return;
			const fresh = mixed.status === 'fulfilled' ? mixed.value :
				{ top: [], songs: [], artists: [], albums: [], playlists: [] };
			const freshSongs = tracks.status === 'fulfilled' ? tracks.value : [];
			const freshVideos = clips.status === 'fulfilled' ? clips.value : [];
			const failed = [mixed, tracks, clips].find(r => r.status === 'rejected');
			if (failed && !freshSongs.length && !freshVideos.length &&
				!Object.values(fresh).some(items => items.length)) throw failed.reason;
			res = fresh;
			songs = freshSongs;
			videos = freshVideos;
			searched = q;
			if (!failed) putCached(key, { res: fresh, songs: freshSongs, videos: freshVideos });
		} catch (e) {
			if (latest !== q) return;
			if (!hit) error = String(e);
		} finally {
			if (latest === q) searching = false;
		}
	}

	// iPhone: what is typed and not searched yet fills the page as you go (SearchLive).
	const live = $derived(platform.isPhone && query.trim().length >= 2 && query.trim() !== searched.trim() && !searching);

	// The results you are about to tap are looked up before you do.
	$effect(() => {
		const first = songRows.slice(0, 2);
		if (!first.length || likedOnly) return;
		const id = setTimeout(() => void api.warm(first), 500);
		return () => clearTimeout(id);
	});

	function searchFor(q: string) {
		query = q;
		submitSearch();
	}

	function submitSearch() {
		if (!query.trim()) return;
		submitted = query;
		// The Search key puts the keyboard away, as in every iPhone app, so the results are in view.
		if (platform.isPhone) (document.activeElement as HTMLElement | null)?.blur();
		const params = new URLSearchParams({ q: query });
		if (cat !== 'all') params.set('cat', cat);
		const href = `/search?${params}`;
		goto(href, { keepFocus: true, replaceState: href === page.url.pathname + page.url.search });
	}

	/** Back to the browse page. `latest` is reset too, so a search still in flight lands nowhere. */
	function clearSearch(input?: HTMLInputElement | null) {
		latest = '';
		lastQuery = '';
		submitted = null;
		query = '';
		searched = '';
		res = null;
		songs = [];
		videos = [];
		error = null;
		searching = false;
		setCat('all');
		input?.focus();
	}

	// Emptying the field by hand is the same as the X (#647): back to the browse page, not the old
	// results under an empty box.
	$effect(() => {
		if (query || !(res || searching || error)) return;
		untrack(() => {
			clearSearch();
			goto('/search', { keepFocus: true });
		});
	});

	function setCat(c: Cat) {
		cat = lastCat = c;
	}

	// A chip or a "See all": the tab starts at its top, not wherever the click was on the one before.
	// Only from a click: arriving by URL must leave the layout's scroll restore alone.
	let root = $state<HTMLElement | null>(null);
	function pickCat(c: Cat) {
		// What the field says now: with the text edited since the last search, a chip searches the new
		// text instead of showing the old results under it.
		const q = query.trim() ? query : latest;
		submitted = q;
		const params = new URLSearchParams({ q });
		if (c !== 'all') params.set('cat', c);
		goto(`/search?${params}`, { keepFocus: true });
		root?.closest('main')?.scrollTo({ top: 0 });
	}

	// The URL owns submitted searches, so Back/Forward restore each query and category.
	// A fresh sidebar visit still opens the last search; Back to an empty search stays empty.
	afterNavigate(({ type }) => {
		const q = page.url.searchParams.get('q') ?? '';
		if (!q && type !== 'popstate' && lastQuery) {
			const params = new URLSearchParams({ q: lastQuery });
			if (lastCat !== 'all') params.set('cat', lastCat);
			goto(`/search?${params}`, { replaceState: true, keepFocus: true });
			return;
		}
		if (!q) {
			// Arriving from the X there is nothing left to clear, and the field may already hold the
			// first letters of the next search.
			if (type === 'popstate' || latest || res || error) clearSearch();
			return;
		}
		const c = page.url.searchParams.get('cat');
		setCat(CATS.includes(c as Cat) ? c as Cat : 'all');
		const own = submitted === q;
		submitted = null;
		if (latest !== q) {
			if (!own) query = q;
			runSearch(q);
		}
	});

	// This page rebuilt with a query in its address (a session refresh remounts the route, and that is
	// not a navigation): run the search again instead of showing the browse page. Once, at mount. As an
	// effect it also ran in the moment between the X emptying the page and the address catching up, and
	// put the old search straight back, so a search could not be cleared.
	onMount(() => {
		const q = page.url.searchParams.get('q') ?? '';
		if (!q || latest) return;
		query = q;
		runSearch(q);
	});

	// --- Albums / Artists / Playlists tabs: a filtered search of their own, fetched on open ----------
	let cards = $state<BrowseItem[]>([]);
	let cardsLoading = $state(false);
	let cardsError = $state<string | null>(null);

	async function loadCards(q: string, c: CardCat) {
		const key = `searchcat:${c}:${q}`;
		const hit = getCached<BrowseItem[]>(key);
		cards = hit ?? [];
		cardsLoading = !hit;
		cardsError = null;
		try {
			const fresh = await api.searchCards(q, c);
			if (q !== searched || c !== cat) return; // the tab or the query moved on
			cards = fresh;
			putCached(key, fresh);
		} catch (e) {
			if (q === searched && c === cat && !hit) cardsError = String(e);
		} finally {
			if (q === searched && c === cat) cardsLoading = false;
		}
	}

	$effect(() => {
		const q = searched;
		const c = cat;
		if (q && (c === 'albums' || c === 'artists' || c === 'playlists')) {
			untrack(() => loadCards(q, c));
		}
	});

	// --- Moods & Genres, the browse page under an empty field ---------------------------------------
	// Keyed by language: YouTube names the tiles in the `hl` it was asked in.
	const moodsKey = () => `moods:${currentLocale.id}`;
	let moods = $state<MoodSection[] | null>(getCached<MoodSection[]>(moodsKey()));
	let moodsAsked = false;
	$effect(() => {
		// Only once the browse page is actually on screen: a return to a search never needs them.
		if (res || searching || moods || moodsAsked) return;
		moodsAsked = true;
		const key = moodsKey();
		api
			.getMoods()
			.then((m) => {
				moods = m;
				putCached(key, m);
			})
			.catch(() => (moods = [])); // the tiles just don't show; recent searches still do
	});

	// Which section is which, by position: the titles are in the user's language, and "For you"
	// only exists signed in. YouTube ends on Moods & moments, then Genres; anything before is ours.
	type MoodKind = 'for-you' | 'moods' | 'genres';
	const moodKind = (i: number, n: number): MoodKind =>
		i === n - 1 ? 'genres' : i === n - 2 ? 'moods' : 'for-you';
	const MOOD_ICON = { 'for-you': StarAward02Icon, moods: SmileIcon, genres: GuitarIcon };

	// Tile covers. localStorage rather than SQLite, like `personal`: only the webview reads them.
	// A category's first playlist changes over weeks, so a stale cover still shows while its
	// replacement is fetched, and a fresh one is never asked for twice.
	const ART_KEY = 'limusic:mood-art';
	const ART_TTL_MS = 7 * 24 * 3600_000;
	type ArtStore = Record<string, { url: string; at: number }>;
	let art = $state<Record<string, string>>({});
	let artAsked = false;

	async function loadArt(sections: MoodSection[]) {
		let store: ArtStore = {};
		try {
			store = JSON.parse(localStorage.getItem(ART_KEY) ?? '{}') ?? {};
		} catch {
			// unreadable or blocked: every cover is a miss this time
		}
		const now = Date.now();
		for (const [p, v] of Object.entries(store)) art[p] = v.url;
		// A section at a time, top first, so the covers on screen land before the ones below.
		for (const sec of sections) {
			const due = sec.items
				.map((m) => m.params)
				.filter((p) => !store[p] || now - store[p].at > ART_TTL_MS);
			if (!due.length) continue;
			try {
				const got = await api.getMoodArt(due);
				for (const [p, url] of Object.entries(got)) {
					art[p] = url;
					store[p] = { url, at: now };
				}
			} catch {
				continue; // offline: the tiles keep their tint, and the next visit asks again
			}
			// Written back without anything past its TTL, so tiles YouTube dropped age out.
			const fresh = Object.fromEntries(
				Object.entries(store).filter(([, v]) => now - v.at <= ART_TTL_MS)
			);
			try {
				localStorage.setItem(ART_KEY, JSON.stringify(fresh));
			} catch {
				// quota or a locked store: covers are decoration
			}
		}
	}

	$effect(() => {
		if (!moods?.length || artAsked) return;
		artAsked = true;
		const sections = moods;
		untrack(() => loadArt(sections));
	});

	function openMood(m: Mood) {
		const q = new URLSearchParams({ id: api.MOODS_CATEGORY_ID, params: m.params, title: m.title });
		goto(`/list?${q.toString()}`);
	}

	// --- Results ----------------------------------------------------------------------------------
	const mixedSongs = $derived([...(res?.songs ?? []), ...(res?.top ?? [])]
		.filter(item => item.kind === 'song').map(asSong));
	const eligible = (row: SongItem) => !likedOnly || haveIt(row);
	const songRows = $derived(ranked(searched, [...songs, ...videos, ...mixedSongs].filter(eligible)));
	// An unrelated provider card must never displace a matching recording.
	const top = $derived(!likedOnly && res?.top[0]?.kind !== 'song' &&
		(!songRows.length || relevance(searched, songRows[0]) < 4) ? res?.top[0] : undefined);
	const songList = $derived(cat === 'songs' ? songRows : songRows.slice(0, 5));
	const videoList = $derived.by(() => {
		const clips = ranked(searched, videos.filter(eligible));
		if (cat === 'videos') return clips;
		return ranked(searched, [...songList, ...clips]).filter(row => !songList.includes(row)).slice(0, 4);
	});
	const selection = trackSelection(
		() => songList,
		() => songList,
		() => `${auth.epoch}:${cat}:${searched}`
	);
	// A second list means a second selection: one shared scope would let a bulk action from the
	// Songs bar act on video rows the user never checked.
	const videoSelection = trackSelection(
		() => videoList,
		() => videoList,
		() => `${auth.epoch}:videos:${cat}:${searched}`
	);
	const nothing = $derived(
		!!res &&
			!top &&
			!songRows.length &&
			!videos.length &&
			!res.albums.length &&
			!res.artists.length &&
			!res.playlists.length
	);

	const CATS: Cat[] = ['all', 'songs', 'videos', 'albums', 'artists', 'playlists'];
	const LABEL = $derived<Record<Cat, string>>({
		all: t('common.all'),
		songs: t('common.songs'),
		videos: t('common.videos'),
		albums: t('common.albums'),
		artists: t('common.artists'),
		playlists: t('common.playlists')
	});
	const chipClass = (active: boolean) =>
		`shrink-0 cursor-pointer rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
			active
				? 'bg-primary text-primary-foreground'
				: 'bg-foreground/5 text-foreground/75 hover:bg-foreground/10 hover:text-foreground'
		}`;

	// The field sits on the header's wash until it pins to the top, and only then needs a
	// background of its own (home's chip bar does the same).
	let stuck = $state(false);
	function stickWatch(node: HTMLElement) {
		const io = new IntersectionObserver(
			([e]) => (stuck = !e.isIntersecting && e.boundingClientRect.top < (e.rootBounds?.top ?? 0)),
			// On the iPhone <main> is padded under a floating header: pinned starts at its padding edge.
			{
				root: node.closest('main'),
				rootMargin: platform.isPhone
					? `-${parseFloat(getComputedStyle(node.closest('main')!).paddingTop) || 0}px 0px 0px 0px`
					: undefined
			}
		);
		io.observe(node);
		return () => io.disconnect();
	}
</script>

{#snippet rows(list: SongItem[], sel: TrackSelection)}
	<TrackSelectionBar selection={sel} />
	{#each list as song, i (JSON.stringify([song.video_id, i]))}
		{#if !likedOnly || haveIt(song)}
		<TrackRow
			{song}
			big
			selection={sel}
			selectionKey={sel.visibleKeys[i]}
			showPlayCount
			active={playback.now?.videoId === song.video_id}
			onplay={() => playSong(song)}
			onAdd={() => openAddToPlaylist(song)}
		/>
		{/if}
	{:else}
		<p class="text-sm text-muted-foreground">{t('common.nothing_found')}</p>
	{/each}
	{#if likedOnly && list.length && !list.some(haveIt)}
		<p class="px-2 py-3 text-sm text-muted-foreground">None of these songs are in your library yet.</p>
	{/if}
{/snippet}

{#snippet cover(params: string)}
	{@const url = art[params]}
	{#if url}
		<!-- 200 for 1x and 400 for 2x, the two sizes MediaCard verified against the CDN. A cover that
		     still fails is dropped for this visit, leaving the frame's tint. -->
		<img
			class="mood-art"
			src={thumb(url, 200)}
			srcset="{thumb(url, 200)} 1x, {thumb(url, 400)} 2x"
			alt=""
			loading="lazy"
			draggable="false"
			onload={(e) => e.currentTarget.classList.add('ready')}
			onerror={() => (art[params] = '')}
		/>
	{/if}
{/snippet}

<!-- Scrolls <main> like every other page, so the layout's scroll snapshot brings you back to where
     you were when you return from a result. isolate: the wash below sits at -z-10 inside it. -->
<div class="relative isolate" bind:this={root}>
	<div
		class="art-wash pointer-events-none absolute inset-x-0 top-0 -z-10 h-72 overflow-hidden"
		aria-hidden="true"
	>
		<div
			class="absolute inset-0 opacity-[0.18]"
			style="background:radial-gradient(90% 75% at 10% 0%, var(--primary) 0%, transparent 70%)"
		></div>
		<div class="absolute inset-0 bg-gradient-to-b from-transparent to-background"></div>
	</div>

	<h1 class="px-6 font-heading font-bold tracking-tight {platform.isPhone ? 'pt-2 text-[32px] leading-tight' : 'pt-10 text-4xl'}">{t('common.search')}</h1>

	<div class="h-px" {@attach stickWatch}></div>
	<div
		class="sticky top-0 z-20 px-6 pb-3 pt-4 transition-colors duration-200 {stuck
			? 'bg-background'
			: ''}"
	>
		<form
			id="search-form"
			class="relative max-w-2xl"
			onsubmit={(e) => {
				e.preventDefault();
				submitSearch();
			}}
		>
			<HugeiconsIcon
				icon={Search01Icon}
				class="pointer-events-none absolute left-4 top-1/2 z-10 h-5 w-5 -translate-y-1/2 text-muted-foreground"
			/>
			<SearchSuggest
				bind:value={query}
				placeholder={platform.isPhone ? `${t('common.songs')}, ${t('common.artists')}, ${t('common.albums')}` : t('common.search_placeholder')}
				panel={!platform.isPhone}
				inputClass="h-12 rounded-full bg-card/80 pl-12 text-base text-ellipsis shadow-sm md:text-base {query ? '' : 'pr-28'}"
				onpick={() => {
					lastQuery = query;
					noteSearch(query);
				}}
			/>
			{#if !query}
				<!-- Listen: name the song playing around you (ListenView, the same on Mac and iPhone). -->
				<button
					type="button"
					class="absolute right-2 top-1/2 z-10 flex h-8 -translate-y-1/2 cursor-pointer items-center gap-1.5 rounded-full bg-foreground px-3 text-[13px] font-semibold text-background transition-[opacity,transform] duration-150 hover:opacity-90 active:scale-95"
					aria-label="Listen"
					title="Name the song playing around you"
					onclick={startListening}
				>
					<HugeiconsIcon icon={AudioWave01Icon} strokeWidth={2} class="h-4 w-4" />Listen
				</button>
			{/if}
			{#if query}
				<button
					type="button"
					class="absolute right-2 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground"
					aria-label={t('a11y.clear_search')}
					title={t('a11y.clear_search')}
					onclick={(e) => {
						clearSearch(e.currentTarget.form?.querySelector('input'));
						goto('/search', { keepFocus: true });
					}}
				>
					<HugeiconsIcon icon={Cancel01Icon} class="h-4 w-4" />
				</button>
			{/if}
		</form>
		{#if (res || searching) && !live}
			<div class="mt-3 flex items-center gap-2">
				<div class="rail flex min-w-0 flex-1 gap-2 overflow-x-auto" role="group" aria-label={t('search.filters')}>
					{#each CATS as c (c)}
						<!-- Hidden with music videos off: there is no such thing as a video search then. -->
						{#if c !== 'videos' || videos.length}
							<button
								class={chipClass(cat === c)}
								aria-pressed={cat === c}
								onclick={() => pickCat(c)}
							>
								{LABEL[c]}
							</button>
						{/if}
					{/each}
				</div>
				{#if cat === 'songs'}
					<button class={chipClass(likedOnly)} aria-pressed={likedOnly} onclick={() => (likedOnly = !likedOnly)}>In my library</button>
					<TrackSelectButton {selection} />
				{:else if cat === 'videos'}
					<TrackSelectButton selection={videoSelection} />
				{/if}
			</div>
		{/if}
		{#if stuck}
			<div
				class="pointer-events-none absolute inset-x-0 top-full h-5 bg-gradient-to-b from-background to-transparent"
			></div>
		{/if}
	</div>

	<div class="px-6 pb-10 {live ? 'pt-0' : 'pt-4'}">
		{#if live}
			<SearchLive
				{query}
				onsearch={searchFor}
				onpick={() => {
					lastQuery = query;
					noteSearch(query);
				}}
			/>
		{:else if error}
			<ErrorState message={error} onRetry={() => runSearch(latest || query)} />
		{:else if searching}
			<div class="flex flex-col gap-10" aria-hidden="true">
				<section>
					<Skeleton class="mb-4 h-6 w-40 rounded" />
					{#each Array(5) as _, i (i)}
						<TrackRowSkeleton />
					{/each}
				</section>
				<section>
					<Skeleton class="mb-4 h-6 w-32 rounded" />
					<div class="flex gap-2 overflow-hidden pb-2">
						{#each Array(5) as _, i (i)}
							<div class="w-40 shrink-0"><MediaCardSkeleton /></div>
						{/each}
					</div>
				</section>
			</div>
		{:else if res && nothing}
			<p class="text-sm text-muted-foreground">{t('common.no_results', { query: searched })}</p>
		{:else if res && cat === 'all'}
			<div class="content-in @container flex flex-col gap-10">
				{#if top || songList.length}
					<div
						class="grid gap-x-8 gap-y-10 {top && songList.length
							? '@4xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]'
							: ''}"
					>
						{#if top}
							<section class="min-w-0">
								<SectionHeading title={t('common.top_result')} icon={SparklesIcon} />
								<TopResult item={top} related={res.top.slice(1)} />
							</section>
						{/if}
						{#if songList.length}
							<section class="min-w-0">
								<SectionHeading
									title={t('common.songs')}
									icon={MusicNote01Icon}
									onMore={() => pickCat('songs')}
								>
									<TrackSelectButton {selection} />
								</SectionHeading>
								{@render rows(songList, selection)}
							</section>
						{/if}
					</div>
				{/if}
				{#if res.albums.length}
					<Shelf title={t('common.albums')} items={res.albums} onMore={() => pickCat('albums')} />
				{/if}
				{#if res.artists.length}
					<Shelf title={t('common.artists')} items={res.artists} onMore={() => pickCat('artists')} />
				{/if}
				{#if videoList.length}
					<section>
						<SectionHeading
							title={t('common.videos')}
							icon={Video01Icon}
							onMore={() => pickCat('videos')}
						>
							<TrackSelectButton selection={videoSelection} />
						</SectionHeading>
						{@render rows(videoList, videoSelection)}
					</section>
				{/if}
				{#if res.playlists.length}
					<Shelf
						title={t('common.playlists')}
						items={res.playlists}
						onMore={() => pickCat('playlists')}
					/>
				{/if}
			</div>
		{:else if res && cat === 'songs'}
			<div class="content-in">{@render rows(songList, selection)}</div>
		{:else if res && cat === 'videos'}
			<div class="content-in">{@render rows(videoList, videoSelection)}</div>
		{:else if res}
			{#if cardsLoading}
				<div class="card-grid">
					{#each Array(12) as _, i (i)}
						<MediaCardSkeleton />
					{/each}
				</div>
			{:else if cardsError}
				<ErrorState message={cardsError} onRetry={() => loadCards(searched, cat as CardCat)} />
			{:else if cards.length}
				<div class="card-grid content-in">
					{#each cards as item (item.id + item.title)}
						<MediaCard {item} />
					{/each}
				</div>
			{:else}
				<p class="text-sm text-muted-foreground">{t('common.nothing_found')}</p>
			{/if}
		{:else}
			<div class="content-in flex flex-col {platform.isPhone ? 'gap-7' : 'gap-10'}">
				{#if !platform.isPhone && listen.phase !== 'idle'}<ListenView />{/if}
				{#if listen.history.length}
					<section>
						<SectionHeading title="Found with Listen" />
						<div class="flex max-w-2xl flex-col">
							{#each listen.history.slice(0, platform.isPhone ? 5 : 8) as f (f.at)}
								<div class="group flex items-center gap-3 border-b border-foreground/[0.08] py-2 last:border-0">
									<button type="button" class="flex min-w-0 flex-1 items-center gap-3 text-left transition-opacity active:opacity-60" onclick={() => playFind(f)}>
										<span class="size-11 shrink-0 overflow-hidden rounded-md bg-muted">
											{#if f.cover ?? f.song?.thumbnail}<img src={f.cover ?? f.song?.thumbnail} alt="" class="h-full w-full object-cover" />{/if}
										</span>
										<span class="min-w-0 flex-1">
											<span class="block truncate text-[15px]">{f.title}</span>
											<span class="block truncate text-[13px] text-muted-foreground">{f.artist} · {new Date(f.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
										</span>
									</button>
									<button type="button" class="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground {platform.isPhone ? '' : 'opacity-0 group-hover:opacity-100'}" aria-label="Start artist radio" title="Start artist radio" onclick={() => radioFind(f)}>
										<HugeiconsIcon icon={Radio01Icon} class="h-4 w-4" />
									</button>
									<button type="button" class="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground {platform.isPhone ? '' : 'opacity-0 group-hover:opacity-100'}" aria-label="Remove" title="Remove" onclick={() => forgetFind(f)}>
										<HugeiconsIcon icon={Cancel01Icon} class="h-3.5 w-3.5" />
									</button>
								</div>
							{/each}
						</div>
					</section>
				{/if}
				{#if personal.searches.length}
					<section>
						<SectionHeading title={t('search.recent')} icon={Clock01Icon}>
							<button
								class="shrink-0 cursor-pointer text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
								onclick={clearSearches}
							>
								{t('search.clear_recent')}
							</button>
						</SectionHeading>
						<div class={platform.isPhone ? 'rail phone-chip-row flex gap-2 overflow-x-auto' : 'flex flex-wrap gap-2'}>
							{#each personal.searches as { q } (q)}
								<div
									class="flex items-center rounded-full bg-foreground/5 text-sm transition-colors hover:bg-foreground/10 {platform.isPhone ? 'shrink-0' : ''}"
								>
									<button
										class="flex cursor-pointer items-center gap-2 py-1.5 pl-3.5 pr-1.5 font-medium text-foreground/80 hover:text-foreground"
										onclick={() => searchFor(q)}
									>
										<HugeiconsIcon icon={Search01Icon} class="h-3.5 w-3.5 text-muted-foreground" />
										{q}
									</button>
									<button
										class="mr-1 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground"
										aria-label={t('search.forget', { query: q })}
										title={t('search.forget', { query: q })}
										onclick={() => forgetSearch(q)}
									>
										<HugeiconsIcon icon={Cancel01Icon} class="h-3 w-3" />
									</button>
								</div>
							{/each}
						</div>
					</section>
				{/if}
				{#if moods === null}
					<section aria-hidden="true">
						<Skeleton class="mb-4 h-6 w-44 rounded" />
						<div class="mood-grid moods">
							{#each Array(12) as _, i (i)}
								<Skeleton class="h-28 rounded-2xl" />
							{/each}
						</div>
					</section>
				{:else}
					{#each moods as sec, i (sec.title)}
						{@const kind = moodKind(i, moods.length)}
						<section>
							<SectionHeading title={sec.title} icon={MOOD_ICON[kind]} />
							<div class="mood-grid {kind}">
								{#each sec.items as m (m.params)}
									<button class="mood" style="--mood: {m.color}" onclick={() => openMood(m)}>
										<span class="mood-title">
											{#if kind === 'genres'}<span class="mood-dot"></span>{/if}{m.title}
										</span>
										{#if kind === 'for-you'}
											<span class="mood-logo"><img src={appIcon.src} alt="" /></span>
											{@render cover(m.params)}
										{:else if kind === 'moods'}
											<span class="mood-pill"></span>
											<span class="mood-disc"><span class="mood-spin">{@render cover(m.params)}</span></span>
										{:else}
											<span class="mood-sleeve">{@render cover(m.params)}</span>
										{/if}
									</button>
								{/each}
							</div>
						</section>
					{/each}
					{#if !moods.length && !personal.searches.length}
						<p class="text-sm text-muted-foreground">{t('common.search_prompt')}</p>
					{/if}
				{/if}
			</div>
		{/if}
	</div>
</div>
