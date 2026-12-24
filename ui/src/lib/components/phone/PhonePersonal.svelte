<script lang="ts">
	// FOF's own library on the iPhone, drawn in the main app's language rather than the old web
	// app's: large title, crimson section marks, tiles, the same track rows and menus as every other
	// list. Same data and actions as the Mac's /personal page (fof.svelte.ts); only the phone-shaped
	// parts differ: pairing a phone and syncing to it are Mac jobs, so they are not offered here.
	import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/svelte';
	import {
		MusicNote01Icon,
		SparklesIcon,
		Clock01Icon,
		Quran01Icon,
		TasbihIcon,
		Moon02Icon,
		PodcastIcon,
		BookOpen01Icon,
		Mosque01Icon,
		SunriseIcon,
		Car01Icon,
		Download04Icon,
		Playlist02Icon,
		PlayIcon,
		ShuffleIcon,
		RefreshIcon,
		Logout01Icon,
		ThumbsUpIcon,
		FireIcon
	} from '@hugeicons/core-free-icons';
	import { library as lib, data, login, logout, refresh } from '$lib/fof.svelte';
	import { choose, type CloudTrack } from '$lib/fof-library';
	import { playPlaylist } from '$lib/api';
	import { playback, toast, openAddToPlaylist } from '$lib/player.svelte';
	import { Input } from '$lib/components/ui/input';
	import SectionHeading from '../SectionHeading.svelte';
	import TrackRow from '../TrackRow.svelte';
	import TrackFilter from '../TrackFilter.svelte';
	import LogoMark from '../LogoMark.svelte';

	type Kind = { id: string; label: string; icon: IconSvgElement; hue: number; pick: (rows: CloudTrack[]) => CloudTrack[] };
	// The music mixes of your own library. A tile with nothing behind it in this account is left out.
	// The web app's own sections are real pages now (FEATURES, below), not filters of your uploads.
	const KINDS: Kind[] = [
		{ id: 'all', label: 'Songs', icon: MusicNote01Icon, hue: 350, pick: (r) => choose(r, 'all') },
		{ id: 'liked', label: 'Liked', icon: ThumbsUpIcon, hue: 330, pick: (r) => choose(r, 'liked') },
		{ id: 'daily', label: 'Made for you', icon: SparklesIcon, hue: 285, pick: (r) => choose(r, 'daily') },
		{ id: 'forgotten', label: 'Rediscover', icon: Clock01Icon, hue: 25, pick: (r) => choose(r, 'forgotten') },
		{ id: 'afro', label: 'Afrobeats', icon: FireIcon, hue: 40, pick: (r) => choose(r, 'afro') },
		{ id: 'hip', label: 'Hip-Hop & R&B', icon: MusicNote01Icon, hue: 260, pick: (r) => choose(r, 'hip') }
	];

	// FOF's own features, rebuilt for the phone (routes/fof/). They need no sign-in, except the
	// ones that read your library (Audiobooks, Downloads).
	const FEATURES: { href: string; label: string; icon: IconSvgElement; hue: number }[] = [
		{ href: '/fof/quran', label: 'Quran', icon: Quran01Icon, hue: 150 },
		{ href: '/fof/hadith', label: 'Hadith', icon: TasbihIcon, hue: 185 },
		{ href: '/fof/lectures', label: 'Lectures', icon: Mosque01Icon, hue: 35 },
		{ href: '/fof/prayers', label: 'Prayer times', icon: SunriseIcon, hue: 45 },
		{ href: '/fof/podcasts', label: 'Podcasts', icon: PodcastIcon, hue: 300 },
		{ href: '/fof/books', label: 'Audiobooks', icon: BookOpen01Icon, hue: 15 },
		{ href: '/fof/sleep', label: 'Sleep', icon: Moon02Icon, hue: 225 },
		{ href: '/fof/drive', label: 'Drive', icon: Car01Icon, hue: 350 },
		{ href: '/fof/downloads', label: 'Downloads', icon: Download04Icon, hue: 330 }
	];

	let email = $state('');
	let password = $state('');
	let query = $state('');
	let kind = $state('all');
	let list = $state<string | null>(null);
	let limit = $state(60);

	const counts = $derived(new Map(KINDS.map((k) => [k.id, k.pick(data.songs).length])));
	const tiles = $derived(KINDS.filter((k) => k.id === 'all' || (counts.get(k.id) ?? 0) > 0));
	const current = $derived(KINDS.find((k) => k.id === kind) ?? KINDS[0]);
	const selected = $derived.by(() => {
		const l = list ? data.lists.find((x) => x.id === list) : null;
		if (!l) return current.pick(data.songs);
		const byId = new Map(data.songs.map((s) => [s.key, s]));
		return l.keys.flatMap((k) => byId.get(k) ?? []);
	});
	const title = $derived(list ? (data.lists.find((x) => x.id === list)?.name ?? 'Playlist') : current.label);
	const matches = $derived.by(() => {
		const q = query.trim().toLowerCase();
		return q ? selected.filter((t) => [t.title, t.artists, t.album].join(' ').toLowerCase().includes(q)) : selected;
	});

	function pick(id: string) {
		kind = id;
		list = null;
		limit = 60;
		document.getElementById('fof-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}
	function pickList(id: string) {
		list = id;
		limit = 60;
		document.getElementById('fof-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}
	function play(i: number, shuffle = false) {
		if (matches.length)
			void playPlaylist(matches, i, undefined, title, shuffle).catch(() => toast.error('Playback could not start.'));
	}
	// More rows as the list nears the bottom, instead of a "Show more" button.
	function more(node: HTMLElement) {
		const io = new IntersectionObserver(([e]) => e.isIntersecting && (limit += 60), { rootMargin: '600px 0px' });
		io.observe(node);
		return () => io.disconnect();
	}
</script>

<div class="px-4 pt-2 pb-6">
	<div class="flex items-end justify-between gap-3">
		<h1 class="font-heading text-[32px] leading-tight font-bold tracking-tight">Personal library</h1>
		{#if lib.owner}
			<div class="flex shrink-0 items-center">
				<button
					type="button"
					class="flex size-11 items-center justify-center rounded-full text-muted-foreground active:bg-foreground/10"
					aria-label="Refresh"
					disabled={lib.busy}
					onclick={refresh}
				>
					<HugeiconsIcon icon={RefreshIcon} class="size-[22px] {lib.busy ? 'animate-spin' : ''}" />
				</button>
				<button
					type="button"
					class="-mr-2 flex size-11 items-center justify-center rounded-full text-muted-foreground active:bg-foreground/10"
					aria-label="Sign out"
					onclick={logout}
				>
					<HugeiconsIcon icon={Logout01Icon} class="size-[22px]" />
				</button>
			</div>
		{/if}
	</div>
	{#if lib.owner}<p class="mt-0.5 truncate text-[15px] text-muted-foreground">{lib.email}</p>{/if}
	{#if lib.error}<p role="alert" class="mt-3 text-[15px] text-primary">{lib.error}</p>{/if}

	<section class="mt-5">
		<div class="grid grid-cols-3 gap-2.5">
			{#each FEATURES as f (f.href)}
				<a
					href={f.href}
					data-tap
					class="flex h-[92px] flex-col justify-between rounded-xl p-3 active:scale-[0.97]"
					style="background:color-mix(in oklab, hsl({f.hue} 60% 42%) 22%, var(--card))"
				>
					<span class="flex size-8 items-center justify-center rounded-lg" style="background:color-mix(in oklab, hsl({f.hue} 70% 55%) 30%, transparent);color:hsl({f.hue} 80% 78%)">
						<HugeiconsIcon icon={f.icon} class="size-[18px]" />
					</span>
					<span class="truncate text-[14px] leading-tight font-semibold">{f.label}</span>
				</a>
			{/each}
		</div>
	</section>

	{#if !lib.owner}
		<!-- Signed out: the app's own card and controls, not the web app's poster. -->
		<form
			class="mt-6 overflow-hidden rounded-2xl border bg-card"
			onsubmit={async (e) => {
				e.preventDefault();
				await login(email, password);
				password = '';
			}}
		>
			<div class="relative px-5 pt-5 pb-4">
				<div
					class="pointer-events-none absolute -top-16 -right-16 size-48 rounded-full opacity-40"
					style="background:radial-gradient(closest-side, var(--primary), transparent)"
				></div>
				<span class="flex size-12 items-center justify-center rounded-xl bg-primary/15 text-primary">
					<LogoMark class="size-8" />
				</span>
				<h2 class="mt-4 font-heading text-[22px] font-bold">Your music, everywhere</h2>
				<p class="mt-1 text-[15px] leading-relaxed text-muted-foreground">
					Sign in with your FOF account to play your own songs, recitations and audiobooks in the same queue as
					everything else.
				</p>
			</div>
			<div class="space-y-3 border-t px-5 pt-4 pb-5">
				<Input type="email" required autocomplete="email" aria-label="Email" placeholder="Email" bind:value={email} class="h-12 rounded-xl text-[16px]" />
				<Input
					type="password"
					required
					autocomplete="current-password"
					aria-label="Password"
					placeholder="Password"
					bind:value={password}
					class="h-12 rounded-xl text-[16px]"
				/>
				<button
					class="h-12 w-full rounded-xl bg-primary text-[16px] font-semibold text-primary-foreground transition-opacity active:opacity-80 disabled:opacity-50"
					disabled={lib.busy}
				>
					{lib.busy ? 'Connecting…' : 'Sign in'}
				</button>
			</div>
		</form>
	{:else}
		<!-- Your own songs: the daily mixes, one grid. -->
		<section class="mt-9">
			<SectionHeading title="Your songs" icon={MusicNote01Icon} />
			<div class="grid grid-cols-2 gap-2.5">
				{#each tiles as k (k.id)}
					{@const on = !list && kind === k.id}
					<button
						type="button"
						data-tap
						onclick={() => pick(k.id)}
						class="relative flex h-[72px] items-center gap-3 overflow-hidden rounded-xl px-3.5 text-left active:scale-[0.97] {on
							? 'ring-2 ring-primary'
							: ''}"
						style="background:color-mix(in oklab, hsl({k.hue} 70% 45%) 26%, var(--card))"
					>
						<span
							class="flex size-9 shrink-0 items-center justify-center rounded-lg"
							style="background:color-mix(in oklab, hsl({k.hue} 75% 55%) 35%, transparent);color:hsl({k.hue} 85% 78%)"
						>
							<HugeiconsIcon icon={k.icon} class="size-5" />
						</span>
						<span class="min-w-0">
							<span class="block truncate text-[15px] leading-tight font-semibold">{k.label}</span>
							<span class="block text-[13px] text-foreground/55 tabular-nums">{counts.get(k.id)}</span>
						</span>
					</button>
				{/each}
			</div>
		</section>

		{#if data.lists.length}
			<section class="mt-9">
				<SectionHeading title="Playlists" icon={Playlist02Icon} />
				<div class="rail -mx-5 flex gap-3 overflow-x-auto px-5 pb-1">
					{#each data.lists as l, i (l.id)}
						<button type="button" data-tap class="w-[132px] shrink-0 text-left active:scale-[0.97]" onclick={() => pickList(l.id)}>
							<span
								class="flex aspect-square w-full items-center justify-center rounded-xl {list === l.id ? 'ring-2 ring-primary' : ''}"
								style="background:linear-gradient(145deg, hsl({(i * 47 + 330) % 360} 55% 38%), hsl({(i * 47 + 20) % 360} 60% 22%))"
							>
								<LogoMark class="size-1/2 text-white/80" />
							</span>
							<span class="mt-2 block truncate text-[15px] font-medium">{l.name}</span>
							<span class="block text-[13px] text-muted-foreground">{l.keys.length} tracks</span>
						</button>
					{/each}
				</div>
			</section>
		{/if}

		<section id="fof-list" class="mt-9 scroll-mt-4">
			<SectionHeading title={title} icon={list ? Playlist02Icon : current.icon} />
			<div class="phone-actions flex items-center gap-2.5">
				<button type="button" class="flex items-center gap-2 rounded-full" disabled={!matches.length} onclick={() => play(0)}>
					<HugeiconsIcon icon={PlayIcon} class="size-5" /> Play
				</button>
				<button type="button" class="flex items-center gap-2 rounded-full" disabled={!matches.length} onclick={() => play(0, true)}>
					<HugeiconsIcon icon={ShuffleIcon} class="size-5" /> Shuffle
				</button>
			</div>
			<div class="mt-3">
				<TrackFilter bind:value={query} placeholder="Search your music" />
			</div>
			<p class="mt-3 px-1 text-[13px] text-muted-foreground tabular-nums">{matches.length} tracks</p>
			<div class="-mx-2 mt-1">
				{#each matches.slice(0, limit) as track, i (track.key)}
					<TrackRow
						song={track}
						active={playback.now?.videoId === track.video_id}
						onplay={() => play(i)}
						onAdd={() => openAddToPlaylist(track)}
					/>
				{:else}
					<p class="px-2 py-10 text-center text-[15px] text-muted-foreground">
						{lib.busy ? 'Loading your library…' : query ? 'Nothing matches that search.' : 'Nothing here yet.'}
					</p>
				{/each}
				{#if matches.length > limit}<div {@attach more}></div>{/if}
			</div>
		</section>
	{/if}
</div>
