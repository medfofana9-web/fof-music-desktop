<script lang="ts">
	// Playlist Tune-Up: what to fix in a playlist, and new songs for it. Each change is a tap.
	import { untrack } from 'svelte';
	import { slide } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { page } from '$app/state';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Cancel01Icon, Tick02Icon } from '@hugeicons/core-free-icons';
	import * as api from '$lib/api';
	import type { SongItem } from '$lib/api';
	import ErrorState from '$lib/components/ErrorState.svelte';
	import LogoMark from '$lib/components/LogoMark.svelte';
	import StartRing from '$lib/components/StartRing.svelte';
	import { readAll } from '$lib/fit.svelte';
	import { library, playFrom, toast } from '$lib/player.svelte';
	import { platform, reducedMotion } from '$lib/platform.svelte';
	import { starting } from '$lib/starting.svelte';
	import { songsFor } from '$lib/suggest.svelte';
	import { thumb } from '$lib/thumb';
	import type { Pick } from '$lib/tune';
	import { apply, leaveIt, lookOver, setCount, type Find, type Undo } from '$lib/tune.svelte';

	const id = $derived(page.params.id ?? '');
	const list = $derived(library.items.find((p) => p.id === id));
	const name = $derived(list?.title ?? page.url.searchParams.get('title') ?? 'Playlist');

	let songs: SongItem[] = [];
	let finds = $state.raw<Find[] | null>(null);
	let fresh = $state.raw<Pick<SongItem>[] | null>(null);
	let error = $state<string | null>(null);
	/** Keys done and still on screen, ticked, for a moment. */
	let done = $state<Record<string, boolean>>({});
	/** Changes run one after another; what is waiting its turn shows a ring. */
	let busy = $state<Record<string, boolean>>({});
	let all = $state<{ n: number; of: number } | null>(null);
	let freshTurn = 0;
	let asking = $state(false);
	const seen = new Set<string>();

	const KINDS: { kind: Find['kind']; title: string }[] = [
		{ kind: 'double', title: 'Saved twice' },
		{ kind: 'dead', title: 'Won’t play anymore' },
		{ kind: 'stray', title: 'Fits better somewhere else' },
		{ kind: 'belongs', title: 'Belongs here, from your library' }
	];
	const left = $derived((finds ?? []).filter((f) => !done[f.key]));
	const ms = (n: number) => (reducedMotion() ? 0 : n);

	async function load(pid: string) {
		songs = [];
		finds = null;
		fresh = null;
		error = null;
		done = {};
		busy = {};
		all = null;
		seen.clear();
		freshTurn = 0;
		try {
			const read = await readAll(pid);
			if (pid !== id) return;
			songs = read;
			void more();
			const found = await lookOver(pid, read);
			if (pid !== id) return;
			finds = found;
			count();
		} catch (e) {
			if (pid === id) error = String(e);
		}
	}
	$effect(() => {
		const pid = id;
		if (pid) untrack(() => void load(pid));
	});
	const count = () => setCount(id, list?.subtitle ?? '', left.length);

	async function more() {
		if (asking) return;
		asking = true;
		const pid = id;
		try {
			const got = await songsFor(songs, { turn: freshTurn++, skip: seen, max: 8 });
			if (pid !== id) return;
			for (const p of got) seen.add(p.song.video_id);
			if (!got.length && fresh?.length) toast('That’s everything for now.');
			else fresh = got;
		} catch (e) {
			if (pid !== id) return;
			if (!fresh) fresh = [];
			toast.error(String(e));
		} finally {
			asking = false;
		}
	}

	let line: Promise<unknown> = Promise.resolve();
	const inLine = <T,>(job: () => Promise<T>): Promise<T> => {
		const next = line.then(job, job);
		line = next.catch(() => {});
		return next;
	};

	async function doOne(f: Find): Promise<Undo | null> {
		if (busy[f.key] || done[f.key]) return null;
		busy[f.key] = true;
		const pid = id;
		try {
			const undo = await inLine(() => apply(pid, songs, f));
			if (pid === id) tickOff(f);
			return undo;
		} catch (e) {
			toast.error(String(e));
			return null;
		} finally {
			delete busy[f.key];
		}
	}
	/** Ticked, then away. */
	function tickOff(f: Find) {
		done[f.key] = true;
		count();
		// Unless it was taken back meanwhile.
		setTimeout(() => done[f.key] && (finds = (finds ?? []).filter((x) => x.key !== f.key)), 700);
	}
	function offerUndo(msg: string, undos: { f: Find; undo: Undo }[]) {
		if (!undos.length) return;
		const pid = id;
		toast.info(msg, {
			label: 'Undo',
			run: async () => {
				toast('Putting it back…');
				try {
					// Last one first, so each finds the neighbours it had.
					for (const { undo } of undos.toReversed()) await inLine(undo);
					if (pid === id) {
						for (const { f } of undos) delete done[f.key];
						const back = undos.map((u) => u.f).filter((f) => !finds?.some((x) => x.key === f.key));
						finds = [...(finds ?? []), ...back];
						songs = await readAll(pid);
						count();
					}
					toast.success(undos.length > 1 ? 'All put back' : 'Put back');
				} catch (e) {
					toast.error(String(e));
				}
			}
		});
	}
	const DONE: Record<Find['kind'], (f: Find) => string> = {
		double: () => 'Extra copy removed',
		dead: (f) => (f.other ? 'Swapped for one that plays' : 'Removed'),
		stray: (f) => `Moved to ${f.to?.title}`,
		belongs: () => `Added to ${name}`
	};
	async function one(f: Find) {
		const undo = await doOne(f);
		if (undo) offerUndo(DONE[f.kind](f), [{ f, undo }]);
	}
	async function everything() {
		if (all) return;
		const todo = left.filter((f) => !busy[f.key]);
		const undos: { f: Find; undo: Undo }[] = [];
		all = { n: 0, of: todo.length };
		for (const f of todo) {
			const undo = await doOne(f);
			if (undo) undos.push({ f, undo });
			all = { n: all.n + 1, of: todo.length };
		}
		all = null;
		offerUndo(undos.length === 1 ? '1 song sorted out' : `${undos.length} songs sorted out`, undos);
	}
	function leave(f: Find) {
		leaveIt(id, f);
		finds = (finds ?? []).filter((x) => x.key !== f.key);
		count();
	}

	const asFind = (p: Pick<SongItem>): Find => ({ key: `belongs|${p.song.video_id}`, kind: 'belongs', song: { ...p.song, set_video_id: undefined }, why: p.why, action: 'Add' });
	async function addFresh(p: Pick<SongItem>) {
		const f = asFind(p);
		if (busy[f.key] || done[f.key]) return;
		busy[f.key] = true;
		const pid = id;
		try {
			const undo = await inLine(() => apply(pid, songs, f));
			done[f.key] = true;
			toast.info(`Added to ${name}`, {
				label: 'Undo',
				run: () =>
					void inLine(undo).then(
						() => delete done[f.key],
						(e) => toast.error(String(e))
					)
			});
		} catch (e) {
			toast.error(String(e));
		} finally {
			delete busy[f.key];
		}
	}
	const playFresh = (i: number) =>
		playFrom({ kind: 'playlist', id: `fresh:${id}`, title: `New for ${name}` }, (fresh ?? []).map((p) => p.song), i, undefined);
</script>

{#snippet cover(song: SongItem)}
	<span class="relative block size-[52px] shrink-0 overflow-hidden rounded-[10px] bg-foreground/[0.07]">
		{#if song.thumbnail}
			<img src={thumb(song.thumbnail, 160)} alt="" class="size-full object-cover {starting.song?.video_id === song.video_id ? 'brightness-[.45]' : ''}" />
		{:else}
			<LogoMark class="m-auto size-3/4 text-foreground/20" />
		{/if}
		{#if starting.song?.video_id === song.video_id}<StartRing class="size-[22px]" />{/if}
	</span>
{/snippet}

{#snippet act(key: string, label: string, run: () => void, what: string)}
	<button
		type="button"
		class="press relative grid h-[34px] min-w-[64px] shrink-0 cursor-pointer place-items-center rounded-full px-3.5 text-[14px] font-semibold transition-colors {done[key]
			? 'bg-foreground text-background'
			: 'bg-foreground/[0.12] hover:bg-foreground/[0.18]'}"
		aria-label={what}
		aria-busy={!!busy[key]}
		disabled={!!busy[key] || !!done[key]}
		onclick={run}
	>
		{#if done[key]}<HugeiconsIcon icon={Tick02Icon} strokeWidth={2.6} class="size-[18px]" />{:else}<span class={busy[key] ? 'opacity-35' : ''}>{label}</span>{/if}
	</button>
{/snippet}

{#snippet skeleton(n: number)}
	{#each Array(n) as _, i (i)}
		<div class="flex items-center gap-3 py-2">
			<div class="size-[52px] rounded-[10px] bg-foreground/[0.07]"></div>
			<div class="flex-1"><div class="h-4 w-2/5 rounded bg-foreground/[0.07]"></div><div class="mt-2 h-3.5 w-3/5 rounded bg-foreground/[0.05]"></div></div>
		</div>
	{/each}
{/snippet}

<div class="mx-auto w-full max-w-[720px] {platform.isPhone ? 'px-5 pt-1 pb-6' : 'p-8 pb-16'}">
	<p class="text-[14px] font-semibold text-foreground/55">{name}</p>
	<h1 class="mt-0.5 font-heading text-[30px] leading-[1.1] font-bold tracking-[-0.028em]">
		{!finds ? 'Looking it over' : left.length ? `${left.length} ${left.length === 1 ? 'song' : 'songs'} to look at` : 'In good shape'}
	</h1>
	<p class="mt-1.5 text-[15px] text-foreground/60">
		{!finds ? 'Going through every song.' : left.length ? 'Nothing changes until you say so.' : 'No doubles, nothing broken, nothing out of place.'}
	</p>

	{#if error}
		<div class="mt-6"><ErrorState message={error} onRetry={() => load(id)} /></div>
	{:else}
		{#if finds}
			{#each KINDS as k (k.kind)}
				{@const rows = finds.filter((f) => f.kind === k.kind)}
				{#if rows.length}
					<section out:slide={{ duration: ms(240), easing: cubicOut }}>
						<h2 class="mt-6 mb-1.5 text-[14px] font-semibold text-foreground/55">{k.title}</h2>
						<div class="rounded-[20px] bg-foreground/[0.06] px-3.5 py-1">
							{#each rows as f, i (f.key)}
								<div class="flex items-center gap-3 py-2.5 {i ? 'border-t border-foreground/[0.08]' : ''}" out:slide={{ duration: ms(240), easing: cubicOut }}>
									{@render cover(f.song)}
									<div class="min-w-0 flex-1">
										<p class="truncate text-[16px] leading-tight font-semibold tracking-[-0.01em]">{f.song.title}</p>
										<p class="mt-1 truncate text-[14px] leading-tight text-foreground/60">{f.why}</p>
									</div>
									{@render act(f.key, f.action, () => one(f), `${f.action}: ${f.song.title}`)}
									<button type="button" class="press -mr-2 -ml-1 grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-foreground/40 hover:text-foreground" aria-label="Leave {f.song.title} as it is" onclick={() => leave(f)} disabled={!!busy[f.key] || !!done[f.key]}>
										<HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} class="size-4" />
									</button>
								</div>
							{/each}
						</div>
					</section>
				{/if}
			{/each}
			{#if left.length > 1 || all}
				<button type="button" class="press mt-5 h-[50px] w-full cursor-pointer rounded-full bg-foreground text-[17px] font-semibold text-background disabled:opacity-70" onclick={everything} disabled={!!all}>
					{all ? `${all.n} of ${all.of}` : `Do all ${left.length}`}
				</button>
			{/if}
		{:else}
			<div class="mt-6 rounded-[20px] bg-foreground/[0.06] px-3.5 py-1" aria-busy="true">{@render skeleton(4)}</div>
		{/if}

		{#if !fresh || fresh.length}
			<div class="mt-9 mb-1 flex items-end justify-between gap-3">
				<div class="min-w-0">
					<h2 class="text-[22px] leading-tight font-bold tracking-[-0.022em]">New for this playlist</h2>
					<p class="mt-0.5 text-[14px] text-foreground/60">Picked from its songs and what you play</p>
				</div>
				{#if fresh}<button type="button" class="press shrink-0 cursor-pointer rounded-full px-1 py-2 text-[15px] font-semibold text-sidebar-primary disabled:opacity-50" onclick={more} disabled={asking}>{asking ? 'Finding…' : 'More'}</button>{/if}
			</div>
			<div class="transition-opacity {asking && fresh ? 'opacity-50' : ''}">
				{#if fresh}
					{#each fresh as p, i (p.song.video_id)}
						<div class="flex items-center gap-3 py-2 {i ? 'border-t border-foreground/[0.08]' : ''}">
							<button type="button" class="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left" onclick={() => playFresh(i)} aria-label="Play {p.song.title}">
								{@render cover(p.song)}
								<span class="min-w-0 flex-1">
									<span class="block truncate text-[16px] leading-tight font-semibold tracking-[-0.01em]">{p.song.title}</span>
									<span class="mt-[3px] block truncate text-[14px] leading-tight text-foreground/60">{p.song.artists}</span>
									<span class="mt-[3px] block truncate text-[13px] leading-tight font-medium text-foreground/85">{p.why}</span>
								</span>
							</button>
							{@render act(`belongs|${p.song.video_id}`, 'Add', () => addFresh(p), `Add ${p.song.title}`)}
						</div>
					{/each}
				{:else}
					{@render skeleton(5)}
				{/if}
			</div>
		{/if}
	{/if}
</div>
