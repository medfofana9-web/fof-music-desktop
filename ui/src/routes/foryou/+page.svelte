<script lang="ts">
	// For You: mixes and playlists made from how you listen (taste.svelte.ts). Same page on Mac and
	// iPhone; the phone shell supplies its header, the Mac gets a large title like Home.
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { PlayIcon, ShuffleIcon, Cancel01Icon, SparklesIcon, PlayListAddIcon, ArrowLeft01Icon } from '@hugeicons/core-free-icons';
	import { playPlaylist, type SongItem, type TopArtist } from '$lib/api';
	import { toast } from '$lib/player.svelte';
	import { platform } from '$lib/platform.svelte';
	import { phone } from '$lib/components/phone/phone.svelte';
	import { thumb } from '$lib/thumb';
	import DesignedCover from '$lib/components/DesignedCover.svelte';
	import TrackRow from '$lib/components/TrackRow.svelte';
	import { buildMixes, makePlaylist, moment, savePlaylist, hideSuggestion, profile, MOOD_WORDS, type Mix } from '$lib/taste.svelte';

	// The last visit's mixes are on screen at once and the new ones take their place when they are built.
	const LAST_MIXES = 'fof-last-mixes';
	function lastMixes(): Mix[] | null {
		try {
			const m = JSON.parse(localStorage.getItem(LAST_MIXES) ?? 'null');
			return Array.isArray(m) && m.length ? m : null;
		} catch {
			return null;
		}
	}
	let mixes = $state<Mix[] | null>(lastMixes());
	let failed = $state('');
	let artists = $state<TopArtist[]>([]);
	// From Home's card: that mix, and back goes Home.
	const fromHome = page.url.searchParams.get('mix') === 'moment' && !!moment.mix;
	let open = $state<Mix | null>(fromHome ? moment.mix : null);

	const homeMix = $derived(fromHome && !!open?.id.startsWith('moment-'));
	const leave = () => (homeMix ? history.back() : (open = null));
	$effect(() => {
		if (!open || !platform.isPhone) return;
		phone.back = leave;
		phone.title = open.title;
		return () => {
			phone.back = null;
			phone.title = '';
		};
	});

	// The playlist maker.
	let mood = $state<string>('');
	let chosen = $state<Record<string, true>>({});
	let length = $state(30);
	let newOnly = $state(false);
	let making = $state(false);
	let saving = $state(false);

	async function load() {
		failed = '';
		try {
			const p = await profile(true);
			artists = p.artists.slice(0, 14);
			mixes = await buildMixes();
			try {
				const json = JSON.stringify(mixes);
				if (json.length < 600_000) localStorage.setItem(LAST_MIXES, json);
			} catch {
				/* storage full: next visit builds from nothing, as before */
			}
		} catch (e) {
			failed = String(e);
			mixes ??= [];
		}
	}
	onMount(load);

	function play(list: SongItem[], i: number | null, shuffle = false, name = 'For You') {
		if (list.length) void playPlaylist(list, i, undefined, name, shuffle).catch(() => toast.error("This can't be played right now."));
	}

	async function make() {
		making = true;
		try {
			const picks = artists.filter((a) => chosen[a.name]);
			const songs = await makePlaylist({ artists: picks, mood: mood || undefined, length, newOnly });
			if (!songs.length) {
				toast.error('Nothing to build from yet. Play a few songs first.');
				return;
			}
			const what = [mood, picks.slice(0, 2).map((a) => a.name).join(' & ')].filter(Boolean).join(' · ') || 'Made for you';
			open = { id: 'made', title: what, why: `${songs.length} songs picked for you${newOnly ? ', all new to you' : ''}`, songs, art: songs.filter((s) => s.thumbnail).slice(0, 4).map((s) => s.thumbnail!) };
		} catch (e) {
			toast.error(String(e));
		} finally {
			making = false;
		}
	}

	async function save(m: Mix) {
		saving = true;
		try {
			await savePlaylist(m.title, m.songs);
			toast.success(`Saved “${m.title}” to your playlists`);
		} catch (e) {
			toast.error(String(e));
		} finally {
			saving = false;
		}
	}

	function notForMe(m: Mix, s: SongItem) {
		hideSuggestion(s);
		m.songs = m.songs.filter((x) => x.video_id !== s.video_id);
	}

	const chip = (on: boolean) =>
		`h-9 shrink-0 rounded-full px-4 text-[14px] font-medium transition-[transform,background-color] active:scale-95 ${on ? 'bg-primary text-primary-foreground' : 'bg-foreground/[0.07] text-foreground/85'}`;
</script>

<div class={platform.isPhone ? 'px-4 pt-2 pb-10' : 'mx-auto max-w-6xl px-6 pt-10 pb-16 lg:px-9'}>
	{#if open}
		{@const m = open}
		<!-- The iPhone's way back is its header's: one drawn here would sit under that header, untappable. -->
		{#if !platform.isPhone}
			<button class="mb-3 flex cursor-pointer items-center gap-1 text-[15px] text-primary active:opacity-60" onclick={leave}>
				<HugeiconsIcon icon={ArrowLeft01Icon} class="size-5" /> {homeMix ? 'Home' : 'For You'}
			</button>
		{/if}
		<div class="flex items-end gap-4">
			<DesignedCover title={m.title} art={m.art} class="size-28 shrink-0 rounded-[14px] sm:size-40" />
			<div class="min-w-0">
				<h1 class="font-heading text-[26px] leading-tight font-bold tracking-tight sm:text-4xl">{m.title}</h1>
				<p class="mt-1 text-[14px] text-muted-foreground">{m.why}</p>
			</div>
		</div>
		<div class="mt-4 mb-4 flex gap-2">
			<button class="flex h-10 flex-1 items-center justify-center gap-2 rounded-full bg-primary text-[15px] font-semibold text-primary-foreground active:scale-[0.98] sm:flex-none sm:px-6" onclick={() => play(m.songs, null, false, m.title)}>
				<HugeiconsIcon icon={PlayIcon} class="size-4" /> Play
			</button>
			<button class="flex h-10 flex-1 items-center justify-center gap-2 rounded-full bg-foreground/[0.08] text-[15px] font-semibold active:scale-[0.98] sm:flex-none sm:px-6" onclick={() => play(m.songs, null, true, m.title)}>
				<HugeiconsIcon icon={ShuffleIcon} class="size-4" /> Shuffle
			</button>
			<button class="flex h-10 items-center justify-center gap-2 rounded-full bg-foreground/[0.08] px-4 text-[15px] font-semibold active:scale-[0.98] disabled:opacity-50" disabled={saving} onclick={() => save(m)} aria-label="Save as playlist">
				<HugeiconsIcon icon={PlayListAddIcon} class="size-4" /><span class="hidden sm:inline">{saving ? 'Saving…' : 'Save as playlist'}</span>
			</button>
		</div>
		<p class="mb-2 text-[12px] text-muted-foreground">Tap × on anything that isn't you. FOF Music learns from it.</p>
		{#each m.songs as song, i (song.video_id)}
			<TrackRow {song} showHave index={i} hideRating onplay={() => play(m.songs, i, false, m.title)}>
				{#snippet trailing()}
					<button class="flex size-9 items-center justify-center rounded-full text-muted-foreground active:bg-foreground/10" aria-label="Not for me" onclick={(e) => { e.stopPropagation(); notForMe(m, song); }}>
						<HugeiconsIcon icon={Cancel01Icon} class="size-4" />
					</button>
				{/snippet}
			</TrackRow>
		{/each}
	{:else}
		<h1 class="mb-1 font-heading font-bold tracking-tight {platform.isPhone ? 'text-[32px] leading-tight' : 'text-4xl'}">For You</h1>
		<p class="mb-5 text-[15px] text-muted-foreground">Made from what you play.</p>

		<a href="/vibe" class="press mb-6 flex items-center gap-3 rounded-[20px] bg-foreground/[0.08] py-4 pr-4 pl-[18px] {platform.isPhone ? '' : 'max-w-[520px] transition-colors hover:bg-foreground/[0.11]'}">
			<span class="min-w-0 flex-1">
				<span class="block text-[18px] leading-tight font-semibold tracking-[-0.015em]">Set the vibe</span>
				<span class="mt-1 block truncate text-[14.5px] leading-tight text-foreground/60">Say what you want to hear</span>
			</span>
			<span class="rounded-full bg-foreground px-4 py-2.5 text-[15px] leading-none font-semibold text-background">Start</span>
		</a>

		{#if mixes === null}
			<div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
				{#each Array(4) as _, i (i)}<div class="aspect-[1/1.27] rounded-[14px] bg-foreground/[0.05]"></div>{/each}
			</div>
		{:else if !mixes.length}
			<p class="rounded-2xl bg-foreground/[0.05] p-4 text-[14px] text-muted-foreground">
				{failed ? "Couldn't build your mixes right now." : 'Play some music and your mixes will show up here.'}
			</p>
		{:else}
			<div class="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 lg:grid-cols-5">
				{#each mixes as m (m.id)}
					<button class="press text-left" onclick={() => (open = m)}>
						<DesignedCover title={m.title} art={m.art} card sub={`${m.songs.length} songs`} class="w-full rounded-[14px]" />
						<p class="mt-2 line-clamp-2 text-[13px] leading-snug text-muted-foreground">{m.why}</p>
					</button>
				{/each}
			</div>
		{/if}

		<section class="mt-9">
			<h2 class="mb-1 font-heading text-[22px] font-bold tracking-[-0.025em]">
				Make a playlist
			</h2>
			<p class="mb-4 text-[14px] text-muted-foreground">Pick a mood, some artists, or both.</p>

			<p class="mb-2 text-[13px] font-semibold text-foreground/70">Mood</p>
			<div class="-mx-5 mb-4 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
				{#each MOOD_WORDS as w (w)}
					<button class={chip(mood === w)} onclick={() => (mood = mood === w ? '' : w)}>{w}</button>
				{/each}
			</div>

			{#if artists.length}
				<p class="mb-2 text-[13px] font-semibold text-foreground/70">Artists you play</p>
				<div class="-mx-5 mb-4 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
					{#each artists as a (a.name)}
						<button class="{chip(!!chosen[a.name])} flex items-center gap-2 pl-1.5" onclick={() => (chosen[a.name] ? delete chosen[a.name] : (chosen[a.name] = true))}>
							{#if a.thumbnail}<img src={thumb(a.thumbnail, 64)} alt="" class="size-6 rounded-full object-cover" />{/if}
							{a.name}
						</button>
					{/each}
				</div>
			{/if}

			<div class="mb-5 flex flex-wrap items-center gap-2">
				{#each [20, 30, 50, 100] as n (n)}
					<button class={chip(length === n)} onclick={() => (length = n)}>{n} songs</button>
				{/each}
				<button class={chip(newOnly)} onclick={() => (newOnly = !newOnly)}>Only new to me</button>
			</div>

			<button class="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary text-[16px] font-semibold text-primary-foreground active:scale-[0.98] disabled:opacity-60 sm:w-auto sm:px-8" disabled={making} onclick={make}>
				<HugeiconsIcon icon={SparklesIcon} class="size-5" /> {making ? 'Making your playlist…' : 'Make it'}
			</button>
		</section>
	{/if}
</div>
