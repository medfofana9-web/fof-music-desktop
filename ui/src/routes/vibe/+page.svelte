<script lang="ts">
	// Set the Vibe: say what you want to hear, and it is made from your songs and a few new ones.
	import { goto } from '$app/navigation';
	import { fade } from 'svelte/transition';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { ArrowLeft01Icon, ArrowRight01Icon, Cancel01Icon, PlayIcon } from '@hugeicons/core-free-icons';
	import type { SongItem } from '$lib/api';
	import LogoMark from '$lib/components/LogoMark.svelte';
	import StartRing from '$lib/components/StartRing.svelte';
	import { phone } from '$lib/components/phone/phone.svelte';
	import { platform, reducedMotion } from '$lib/platform.svelte';
	import { playback, playFrom, toast } from '$lib/player.svelte';
	import { starting } from '$lib/starting.svelte';
	import { hideSuggestion } from '$lib/taste.svelte';
	import { thumb } from '$lib/thumb';
	import { secondsOf } from '$lib/vibe';
	import { makeVibe, ownSongs, saveVibe, type Made } from '$lib/vibe.svelte';

	const LAST = 'fof:vibe:last';
	const START = ['Sunday morning, soft and slow', 'Workout, no slow songs', '90s R&B for dinner', 'Dancehall party'];
	function past(): string[] {
		try {
			const l = JSON.parse(localStorage.getItem(LAST) ?? '[]');
			return Array.isArray(l) ? l.filter((x) => typeof x === 'string') : [];
		} catch {
			return [];
		}
	}
	let recent = $state.raw(past());
	// Yours first, then the starters they don't repeat: five in all.
	const ideas = $derived([...recent, ...START.filter((s) => !recent.includes(s))].slice(0, 5));

	let text = $state('');
	let making = $state('');
	let made = $state.raw<Made | null>(null);
	let title = $state('');
	let saving = $state(0);
	let saved = $state('');
	let run = 0;

	// Reading your playlists is the slow part, so it starts while you type.
	$effect(() => void ownSongs().catch(() => {}));

	const back = () => ((made = null), (making = ''), run++);
	$effect(() => {
		if (!platform.isPhone || (!made && !making)) return;
		phone.back = back;
		phone.title = made ? title : '';
		return () => ((phone.back = null), (phone.title = ''));
	});

	async function make(what = text) {
		what = what.trim();
		if (!what || making) return;
		text = what;
		making = what;
		saved = '';
		const mine = ++run;
		(document.activeElement as HTMLElement | null)?.blur();
		try {
			const got = await makeVibe(what);
			if (mine !== run) return;
			if (got.songs.length < 4) throw 'Not enough songs for that one. Try saying it another way.';
			made = got;
			title = got.vibe.title;
			recent = [what, ...recent.filter((r) => r !== what)].slice(0, 5);
			try {
				localStorage.setItem(LAST, JSON.stringify(recent));
			} catch {
				/* storage full: not remembered */
			}
		} catch (e) {
			if (mine === run) toast.error(String(e));
		} finally {
			if (mine === run) making = '';
		}
	}

	const songs = $derived((made?.songs ?? []).map((c) => c.song));
	const secs = $derived(songs.reduce((n, s) => n + (secondsOf(s) || 210), 0));
	const long = $derived.by(() => {
		const m = Math.round(secs / 60);
		return m >= 60 ? `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
	});
	const yours = $derived((made?.songs ?? []).filter((c) => c.mine).length);
	const about = $derived(`${songs.length} songs, ${long}. ${yours === songs.length ? 'All from your music.' : yours ? `${yours} from your music, ${songs.length - yours} new.` : 'All new to you.'}`);

	const CURVES = {
		up: { d: 'M3 72C80 70 110 58 165 42S270 12 347 9', ends: ['Starts slow', 'Builds up'] },
		down: { d: 'M3 9C80 12 110 24 165 40S270 70 347 72', ends: ['Starts strong', 'Winds down'] },
		wave: { d: 'M3 72C70 70 120 10 200 9S300 60 347 70', ends: ['Builds up', 'Winds down'] }
	} as const;
	const curve = $derived(made && made.vibe.shape !== 'flat' ? CURVES[made.vibe.shape] : null);

	const play = (i: number | null) => playFrom({ kind: 'playlist', id: `vibe:${title}`, title }, songs, i, undefined);
	function drop(s: SongItem) {
		if (!made) return;
		const was = made;
		made = { ...made, songs: made.songs.filter((c) => c.song !== s) };
		hideSuggestion(s);
		toast.info('Left out', { label: 'Undo', run: () => (made = was) });
	}
	async function save() {
		if (saving || saved) return;
		saving = 1;
		try {
			const { id, missed } = await saveVibe(title.trim() || 'My Vibe', songs, (n) => (saving = n));
			saved = id;
			toast.info(missed ? `Saved. ${missed} ${missed === 1 ? 'song' : 'songs'} couldn't be added.` : 'Saved to your playlists', { label: 'Open', run: () => void goto(`/playlist/${encodeURIComponent(id)}`) });
		} catch (e) {
			toast.error(String(e));
		} finally {
			saving = 0;
		}
	}
	const ms = (n: number) => (reducedMotion() ? 0 : n);
</script>

<div class="mx-auto w-full max-w-[720px] {platform.isPhone ? 'px-5 pt-1 pb-6' : 'p-8 pb-16'}">
	{#if made}
		<div in:fade={{ duration: ms(220) }}>
			{#if !platform.isPhone}
				<button class="mb-3 flex cursor-pointer items-center gap-1 text-[15px] text-foreground/60 hover:text-foreground" onclick={back}><HugeiconsIcon icon={ArrowLeft01Icon} class="size-5" /> Set the vibe</button>
			{/if}
			<h1 class="sr-only">{title}</h1>
			<input bind:value={title} aria-label="Name" maxlength="60" disabled={!!saving || !!saved} class="w-full truncate bg-transparent font-heading !text-[30px] leading-[1.15] font-bold tracking-[-0.028em] outline-none" />
			<p class="mt-1 text-[15px] text-foreground/70">{about}</p>
			{#if made.vibe.heard.length}<p class="mt-1 text-[13px] font-medium text-foreground/45">{made.vibe.heard.join('  ·  ')}</p>{/if}
			{#if curve}
				<svg viewBox="0 0 350 82" class="mt-4 w-full max-w-[520px]" aria-hidden="true">
					<defs>
						<linearGradient id="vibe-line" x1="0" x2="1">
							{#each made.vibe.shape === 'up' ? ['#5a8dff', '#ff9f43', '#ff4d5e'] : made.vibe.shape === 'down' ? ['#ff4d5e', '#ff9f43', '#5a8dff'] : ['#5a8dff', '#ff4d5e', '#5a8dff'] as c, i (i)}<stop offset={i / 2} stop-color={c} />{/each}
						</linearGradient>
						<linearGradient id="vibe-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".18" /><stop offset="1" stop-color="currentColor" stop-opacity="0" /></linearGradient>
					</defs>
					<path d="{curve.d}V82H3z" fill="url(#vibe-fill)" /><path d={curve.d} stroke="url(#vibe-line)" stroke-width="4" fill="none" stroke-linecap="round" />
				</svg>
				<div class="flex max-w-[520px] justify-between text-[13px] text-foreground/55"><span>{curve.ends[0]}</span><span>{curve.ends[1]}</span></div>
			{/if}
			<div class="mt-4 mb-3 flex gap-2.5 {platform.isPhone ? '' : 'max-w-[420px]'}">
				<button type="button" class="press flex h-[48px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-foreground text-[16px] font-semibold text-background" onclick={() => play(null)}><HugeiconsIcon icon={PlayIcon} class="size-[18px] fill-current" />Play</button>
				<button type="button" class="press h-[48px] flex-1 cursor-pointer rounded-full bg-foreground/[0.12] text-[16px] font-semibold disabled:opacity-60" onclick={save} disabled={!!saving || !!saved}>{saving ? `${saving} of ${songs.length}` : saved ? 'Saved' : 'Save playlist'}</button>
			</div>
			{#each made.songs as c, i (c.song.video_id)}
				{@const on = playback.now?.videoId === c.song.video_id}
				<div class="flex items-center gap-1 {i ? 'border-t border-foreground/[0.08]' : ''}">
					<button type="button" class="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-2 text-left" onclick={() => play(i)} aria-label="Play {c.song.title}">
						<span class="relative block size-[52px] shrink-0 overflow-hidden rounded-[10px] bg-foreground/[0.07]">
							{#if c.song.thumbnail}<img src={thumb(c.song.thumbnail, 160)} alt="" loading="lazy" class="size-full object-cover {starting.song?.video_id === c.song.video_id ? 'brightness-[.45]' : ''}" />{:else}<LogoMark class="m-auto size-3/4 text-foreground/20" />{/if}
							{#if starting.song?.video_id === c.song.video_id}<StartRing class="size-[22px]" />{/if}
						</span>
						<span class="min-w-0 flex-1">
							<span class="block truncate text-[16px] leading-tight font-semibold tracking-[-0.01em] {on ? 'text-primary' : ''}">{c.song.title}</span>
							<span class="mt-1 block truncate text-[14px] leading-tight text-foreground/60">{c.song.artists}{c.from ? ` · ${c.from}` : c.mine ? '' : ' · New to you'}</span>
						</span>
					</button>
					<button type="button" class="press -mr-2 grid size-10 shrink-0 cursor-pointer place-items-center rounded-full text-foreground/40 hover:text-foreground" aria-label="Leave out {c.song.title}" onclick={() => drop(c.song)} disabled={!!saving}><HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} class="size-4" /></button>
				</div>
			{/each}
		</div>
	{:else}
		<h1 class="font-heading {platform.isPhone ? 'text-[36px]' : 'text-[40px]'} leading-[1.05] font-bold tracking-[-0.032em]">Set the vibe</h1>
		<p class="mt-2 text-[16px] text-foreground/65">Say what you want to hear.</p>
		<form class="mt-6 rounded-[24px] bg-foreground/[0.09] p-5 ring-1 ring-foreground/[0.1] ring-inset focus-within:ring-foreground/30" onsubmit={(e) => (e.preventDefault(), make())}>
			<textarea
				bind:value={text}
				rows="3"
				maxlength="200"
				enterkeyhint="go"
				placeholder="Afrobeats for a two-hour drive. Start slow and build up."
				aria-label="What you want to hear"
				readonly={!!making}
				class="block w-full resize-none bg-transparent !text-[22px] leading-[1.3] font-semibold tracking-[-0.02em] outline-none placeholder:text-foreground/30"
				onkeydown={(e) => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), make())}
			></textarea>
			<div class="mt-3 flex items-center justify-between gap-3">
				<span class="min-w-0 truncate text-[14px] text-foreground/60" aria-live="polite">{making ? 'Going through your music…' : ''}</span>
				<button type="submit" class="press relative h-[46px] min-w-[104px] shrink-0 cursor-pointer rounded-full bg-foreground px-6 text-[16px] font-semibold text-background disabled:opacity-40" disabled={!text.trim() || !!making}>{making ? 'Making' : 'Make it'}</button>
			</div>
		</form>
		<div class="mt-7 transition-opacity {making ? 'pointer-events-none opacity-30' : ''}">
			<h2 class="mb-1 text-[14px] font-semibold text-foreground/55">{recent.length ? 'Again, or something else' : 'Or start from one of these'}</h2>
			{#each ideas as idea, i (idea)}
				<button type="button" class="flex min-h-[52px] w-full cursor-pointer items-center gap-3 text-left text-[17px] font-medium {i ? 'border-t border-foreground/[0.08]' : ''}" onclick={() => make(idea)}>
					<span class="min-w-0 flex-1 truncate">{idea}</span><HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} class="size-[18px] text-foreground/40" />
				</button>
			{/each}
		</div>
	{/if}
</div>
