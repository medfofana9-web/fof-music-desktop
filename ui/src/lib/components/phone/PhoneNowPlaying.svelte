<script lang="ts">
	import FitRow from '../FitRow.svelte';
	import { fingerSlider } from './fingerSlider';
	import { coverWash } from './coverWash';
	// Now Playing on the iPhone. The Mac's player view, held in one hand: the cover as the
	// centrepiece in the same lit room (artroom.svelte.ts: the baked wash, the mesh off its colour,
	// the glow behind it), then what's playing, the scrubber and the transport where the thumb is.
	// Lyrics, Up Next and the artist slide over the cover while the controls stay put; the lyrics
	// and queue are the Mac's own components (tap a line to seek, drag to reorder, windowed rows).
	// Swipe down to put it away, sideways on the cover to change songs, tap the cover for lyrics.
	// Sideways, the Mac's layout: cover and controls on the left, the queue or lyrics beside them.
	import { fade, fly } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { beforeNavigate, goto } from '$app/navigation';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		ArrowDown01Icon,
		FavouriteIcon,
		FavouriteFilledIcon,
		LyricsIcon,
		VolumeNoneIcon,
		Add01Icon,
		PreviousIcon,
		NextIcon,
		PlayIcon,
		PauseIcon,
		RepeatIcon,
		RepeatOne01Icon,
		Queue01Icon,
		Comment01Icon,
		GoBackward15SecIcon,
		GoForward15SecIcon,
		VolumeHighIcon,
		MusicNoteSquare02Icon
	} from '@hugeicons/core-free-icons';
	import * as api from '$lib/api';
	import {
		startRadio,
		cycleRepeat,
		np,
		openAddToPlaylist,
		pageCover,
		playback,
		SKIP_SECS,
		skipBy,
		toggleNowPlayingRating
	} from '$lib/player.svelte';
	import { artRoom } from '$lib/artroom.svelte';
	import { appearance } from '$lib/theme.svelte';
	import { isMissingThumb, thumb } from '$lib/thumb';
	import { t } from '$lib/i18n.svelte';
	import { platform, reducedMotion } from '$lib/platform.svelte';
	import ArtistLine from '../ArtistLine.svelte';
	import ExplicitIcon from '../ExplicitIcon.svelte';
	import LiveBadge from '../LiveBadge.svelte';
	import LogoMark from '../LogoMark.svelte';
	import LyricsView from '../LyricsView.svelte';
	import CoverLyric from '../CoverLyric.svelte';
	import QueueList from '../QueueList.svelte';
	import CommentsView from '../CommentsView.svelte';
	import ShuffleMark from '../ShuffleMark.svelte';
	import SpeedPicker from '../SpeedPicker.svelte';
	import TrackMenu from '../TrackMenu.svelte';
	import ArtistDeviceLibrary from './ArtistDeviceLibrary.svelte';
	import { phone, tick } from './phone.svelte';

	beforeNavigate(() => {
		np.open = false;
		phone.panel = null;
	});

	const room = artRoom();
	const landscape = $derived(platform.landscape);
	// Sideways there is always a column for the queue or the lyrics.
	const panel = $derived(landscape ? (phone.panel === 'lyrics' ? 'lyrics' : phone.panel === 'artist' ? 'artist' : phone.panel === 'artist-library' ? 'artist-library' : 'queue') : phone.panel);
	const togglePanel = (p: NonNullable<typeof phone.panel>) => {
		tick();
		phone.panel = phone.panel === p ? null : p;
	};

	const currentSong = $derived.by(() => {
		const cur = playback.queue.items[playback.queue.currentIndex];
		return cur?.video_id === playback.now?.videoId ? cur : null;
	});
	const local = $derived(!!playback.now && api.isLocalId(playback.now.videoId));
	const albumId = $derived(!local ? currentSong?.album_id : undefined);
	const album = $derived(playback.now?.album ?? currentSong?.album);
	const episode = $derived(!!playback.now?.isEpisode);
	const hasArtistLibrary = $derived(!episode && !playback.now?.live && !!playback.now?.artists?.trim()
		&& !playback.now?.videoId.startsWith('FOFURL:') && !playback.queue.sourceId?.startsWith('FOFSPOKEN:'));
	$effect(() => { if (phone.panel === 'artist-library' && !hasArtistLibrary) phone.panel = null; });
	const shuffleOn = $derived(playback.queue.shuffle ?? false);
	const dynamicOn = $derived(shuffleOn && !!playback.queue.dynamic);
	const repeat = $derived(playback.queue.repeat ?? 'off');

	// The cover steps down through sizes until one loads, as the Mac's view does.
	let attempt = $state(0);
	$effect(() => {
		playback.now?.thumbnail;
		attempt = 0;
	});
	const srcs = $derived([720, 400, 120].map((px) => thumb(playback.now?.thumbnail, px)));
	const src = $derived(srcs[attempt]);

	let justLiked = $state(false);
	function toggleLike() {
		if (playback.rating !== 'like') justLiked = true;
		tick();
		toggleNowPlayingRating();
	}
	function addToPlaylist() {
		const now = playback.now!;
		openAddToPlaylist(
			currentSong ?? {
				video_id: now.videoId,
				title: now.title,
				artists: now.artists,
				artist_id: now.artistId,
				thumbnail: now.thumbnail,
				duration: now.duration
			}
		);
	}

	// --- scrubber: the player bar's, with a local value while the finger is on it ---------------
	let seekDrag = $state<number | null>(null);
	const shownPosition = $derived((seekDrag ?? playback.position) / playback.speed);
	const shownDuration = $derived(playback.duration / playback.speed);
	const seekPct = $derived(shownDuration > 0 ? Math.min(1, Math.max(0, shownPosition / shownDuration)) : 0);
	const fmt = (secs: number) => {
		if (!secs || secs < 0) return '0:00';
		const s = Math.floor(secs);
		const h = Math.floor(s / 3600);
		const m = Math.floor((s % 3600) / 60);
		return `${h ? `${h}:` : ''}${h ? String(m).padStart(2, '0') : m}:${String(s % 60).padStart(2, '0')}`;
	};
	function onSeekInput(e: Event) {
		seekDrag = Number((e.target as HTMLInputElement).value) * playback.speed;
	}
	function seekTo(secs: number) {
		const v = secs * playback.speed;
		playback.position = v;
		seekDrag = null;
		api.seek(v);
	}
	function onSeekCommit(e: Event) {
		const v = Number((e.target as HTMLInputElement).value) * playback.speed;
		playback.position = v;
		seekDrag = null;
		api.seek(v);
	}

	// --- radio: the artist's radio, from whatever is playing (the song's own radio when there's no artist)
	function artistRadio() {
		tick();
		const now = playback.now;
		if (!now) return;
		const run = now.artistRuns?.find((r) => r.id);
		const id = run?.id ?? now.artistId;
		if (id) startRadio('artist', id, run?.text ?? now.artists, undefined, { keep: true });
		else startRadio('song', now.videoId, now.title);
	}

	// --- volume: the app's own level, the same one the Mac's player bar sets ----------------------
	let volDrag = $state<number | null>(null);
	const shownVolume = $derived(volDrag ?? playback.volume);
	function setVol(v: number) {
		v = Math.round(v);
		volDrag = v;
		playback.volume = v;
		api.setVolume(v).catch(() => {});
	}
	function onVolume(e: Event) {
		const v = Number((e.target as HTMLInputElement).value);
		volDrag = v;
		playback.volume = v;
		api.setVolume(v).catch(() => {});
	}

	// --- artist panel -----------------------------------------------------------------------------
	const artistId = $derived(playback.now?.artistRuns?.find((r) => r.id)?.id ?? playback.now?.artistId);
	let artist = $state<api.ArtistPage | null>(null);
	let artistFor = '';
	$effect(() => {
		if (panel !== 'artist' || !artistId || artistFor === artistId) return;
		const id = artistId;
		artistFor = id;
		artist = null;
		api.getArtist(id).then((a) => {
			if (artistFor === id) artist = a;
		}).catch(() => {});
	});

	// --- gestures ---------------------------------------------------------------------------------
	// Down anywhere outside a scroller or the scrubber dismisses; sideways on the cover changes song.
	let sheetY = $state(0);
	let artX = $state(0);
	let settle = $state(false);
	let g: { x: number; y: number; t: number; axis: null | 'x' | 'y'; onArt: boolean; scrollTop: number } | null = null;
	function gStart(e: TouchEvent) {
		const target = e.target as Element;
		if (e.touches.length !== 1 || target.closest('input, [data-menu], [data-scrub]')) return void (g = null);
		// Inside a list, only a pull down from its very top closes the view.
		const list = target.closest('[data-np-scroll]') ? target.closest<HTMLElement>('.overflow-y-auto') : null;
		g = {
			x: e.touches[0].clientX,
			y: e.touches[0].clientY,
			t: performance.now(),
			axis: null,
			onArt: !!target.closest('[data-np-art]'),
			scrollTop: list ? list.scrollTop : 0
		};
		settle = false;
	}
	function gMove(e: TouchEvent) {
		if (!g) return;
		const mx = e.touches[0].clientX - g.x;
		const my = e.touches[0].clientY - g.y;
		if (!g.axis && Math.hypot(mx, my) > 10) {
			g.axis = Math.abs(mx) > Math.abs(my) ? 'x' : 'y';
			if (g.axis === 'y' && (my < 0 || g.scrollTop > 0)) return void (g = null);
			if (g.axis === 'x' && !g.onArt) return void (g = null);
		}
		if (g.axis === 'y') {
			sheetY = Math.max(0, my);
		} else if (g.axis === 'x') artX = mx;
	}
	function gEnd() {
		if (!g) return;
		const fast = performance.now() - g.t < 250;
		const was = g;
		g = null;
		settle = true;
		if (was.axis === 'y') {
			if (sheetY > 140 || (fast && sheetY > 50)) {
				np.open = false;
				return;
			}
			sheetY = 0;
		} else if (was.axis === 'x') {
			if (Math.abs(artX) > 80 || (fast && Math.abs(artX) > 30)) {
				const forward = artX < 0;
				tick();
				artX = (forward ? -1 : 1) * window.innerWidth;
				setTimeout(() => {
					settle = false;
					artX = 0;
					if (forward) api.nextTrack();
					else api.prevTrack();
				}, reducedMotion() ? 0 : 180);
			} else artX = 0;
		}
	}

	// Tapping the cover: lyrics over it, and back.
	function artTap() {
		if (Math.abs(artX) > 4) return;
		togglePanel('lyrics');
	}

	// The routed page is hidden once this has fully covered it (+layout's pageCover effect).
	let sheet: HTMLElement;
	$effect(() => {
		const frame = requestAnimationFrame(() => {
			if (!sheet.getAnimations().length) pageCover.player = true;
		});
		return () => {
			cancelAnimationFrame(frame);
			pageCover.player = false;
		};
	});
	const flyMs = $derived(reducedMotion() ? 0 : 380);
</script>

{#snippet cover(size: string)}
	<div
		data-np-art
		data-ctx
		class="relative"
		style="width:{size};height:{size};transform:translateX({artX}px) rotate({artX / 60}deg);opacity:{1 -
			Math.min(0.5, Math.abs(artX) / 700)};transition:{settle ? 'transform .2s ease-out, opacity .2s' : 'none'}"
	>
		<!-- The light the cover sits in, as on the Mac: a gradient, never a blurred shadow. -->
		<div class="pointer-events-none absolute -inset-[16%] -z-10 opacity-70 dark:opacity-80" style="background-image:{room.glow}"></div>
		<button type="button" class="block h-full w-full" onclick={artTap} aria-label={t('player.lyrics')} data-ctx-button>
			{#key playback.now?.videoId}
				<div class="h-full w-full" in:fade={{ duration: reducedMotion() ? 0 : 260 }}>
					{#if src && attempt < srcs.length}
						<img
							{src}
							alt=""
							draggable="false"
							onerror={() => attempt++}
							onload={(e) => isMissingThumb(e) && attempt++}
							style={srcs[2] ? `background-image:url(${srcs[2]})` : undefined}
							class="h-full w-full rounded-[14px] bg-cover object-cover shadow-[0_18px_50px_-20px_rgb(0_0_0/0.65)] transition-transform duration-500 ease-[cubic-bezier(.2,0,0,1)] {playback.paused && !landscape ? 'scale-[0.9]' : ''}"
						/>
					{:else}
						<div class="flex h-full w-full items-center justify-center rounded-[14px] bg-muted text-muted-foreground/20">
							<LogoMark class="size-3/4" />
						</div>
					{/if}
				</div>
			{/key}
		</button>
		{#if currentSong}
			<!-- Long-press the cover for the song's menu, as right-click does on the Mac. Hidden
			     trigger: the ⋯ in the top bar is the visible one. -->
			<div class="sr-only">
				<TrackMenu song={currentSong} linksOnly playlistId={playback.queue.sourceId} queueIndex={playback.queue.currentIndex} onAdd={() => openAddToPlaylist(currentSong!)} />
			</div>
		{/if}
	</div>
{/snippet}

{#snippet info()}
	<div class="flex items-center gap-2">
		<div class="min-w-0 flex-1">
			<div class="flex min-w-0 items-center gap-2">
				<!-- Wraps to two lines rather than scrolling: the whole title is readable at a glance. -->
<p class="line-clamp-2 min-w-0 text-[21px] leading-[1.2] font-semibold tracking-[-0.02em] [overflow-wrap:anywhere]" title={playback.now?.title ?? ''}>{playback.now?.title ?? ''}</p>
				{#if currentSong?.explicit}<ExplicitIcon class="size-4 shrink-0 text-muted-foreground" />{/if}
			</div>
<div class="mt-0.5 flex min-w-0 items-baseline gap-1.5 text-[19px] leading-snug tracking-[-0.01em]">
				<ArtistLine runs={playback.now?.artistRuns} text={playback.now?.artists ?? ''} class="min-w-0 truncate text-foreground/65" />
				{#if album && appearance.playerAlbum && !landscape}
					<span class="shrink-0 text-foreground/35" aria-hidden="true">·</span>
					{#if albumId}
						<button type="button" class="min-w-0 truncate text-foreground/65" onclick={() => goto(`/album/${encodeURIComponent(albumId)}`)}>{album}</button>
					{:else}
						<span class="min-w-0 truncate text-foreground/65">{album}</span>
					{/if}
				{/if}
			</div>
		</div>
{#if !landscape}
			<!-- Like and the song's menu in small round glass buttons, as Apple Music has them. -->
			<div class="flex shrink-0 items-center gap-2.5">
				{#if !local}
					<button
						type="button"
						onclick={toggleLike}
						aria-label={t('common.like')}
						aria-pressed={playback.rating === 'like'}
						class="np-glass flex size-[34px] items-center justify-center rounded-full transition-transform duration-150 active:scale-90"
					>
						<span class="inline-flex" class:animate-heart-pop={justLiked} onanimationend={() => (justLiked = false)}>
							<HugeiconsIcon icon={FavouriteIcon} altIcon={FavouriteFilledIcon} showAlt={playback.rating === 'like'} class="size-[18px]" />
						</span>
					</button>
				{/if}
				{#if currentSong}
					<TrackMenu
						song={currentSong}
						linksOnly
						playlistId={playback.queue.sourceId}
						queueIndex={playback.queue.currentIndex}
						onAdd={() => openAddToPlaylist(currentSong!)}
						triggerClass="np-glass flex size-[34px] min-h-0! min-w-0! items-center justify-center rounded-full active:scale-90 transition-transform [&_svg]:size-[18px]"
					/>
				{/if}
			</div>
		{/if}
	</div>
	{#if currentSong && !episode && !local && !landscape && !playback.now?.live}
		<FitRow song={currentSong} class="fit-row pt-3" />
	{/if}
{/snippet}

{#snippet scrubber()}
	{#if playback.now?.live}
		<div class="flex h-12 items-center justify-center"><LiveBadge /></div>
	{:else}
		<div class="pt-1">
			<div
				data-scrub
				class="np-scrub -my-2.5 py-2.5"
				use:fingerSlider={{
					min: 0,
					max: shownDuration || 0,
					value: () => shownPosition,
					onMove: (v) => (seekDrag = v * playback.speed),
					onEnd: seekTo
				}}
			>
			<input
				type="range"
class="range np-range block w-full"
				style="--pct:{seekPct * 100}%"
				min="0"
				max={shownDuration || 0}
				step="0.1"
				value={shownPosition}
				oninput={onSeekInput}
				onchange={onSeekCommit}
				aria-label={t('player.seek')}
			/>
			</div>
<div class="mt-1.5 flex justify-between text-[12px] font-medium text-foreground/50 tabular-nums">
				<span>{fmt(shownPosition)}</span>
				<span>-{fmt(Math.max(0, shownDuration - shownPosition))}</span>
			</div>
		</div>
	{/if}
{/snippet}

{#snippet glyph(kind: 'play' | 'pause' | 'prev' | 'next', cls: string)}
	<!-- Solid transport marks, drawn the way iOS draws them: rounded, filled, no outline. -->
	<svg viewBox="0 0 48 48" class={cls} aria-hidden="true" fill="currentColor">
		{#if kind === 'play'}
			<path d="M14 9.6c0-1.9 2-3 3.6-2l23.3 14.4c1.5.9 1.5 3.1 0 4L17.6 40.4c-1.6 1-3.6-.1-3.6-2V9.6z" />
		{:else if kind === 'pause'}
			<rect x="11" y="8" width="9" height="32" rx="2.5" /><rect x="28" y="8" width="9" height="32" rx="2.5" />
		{:else if kind === 'next'}
			<path d="M4 13.3c0-1.6 1.8-2.6 3.2-1.7L22 21.3c1.2.8 1.2 2.6 0 3.4L7.2 34.4C5.8 35.3 4 34.3 4 32.7V13.3z" /><path d="M24 13.3c0-1.6 1.8-2.6 3.2-1.7L42 21.3c1.2.8 1.2 2.6 0 3.4L27.2 34.4c-1.4.9-3.2-.1-3.2-1.7V13.3z" />
		{:else}
			<path d="M44 13.3c0-1.6-1.8-2.6-3.2-1.7L26 21.3c-1.2.8-1.2 2.6 0 3.4l14.8 9.7c1.4.9 3.2-.1 3.2-1.7V13.3z" /><path d="M24 13.3c0-1.6-1.8-2.6-3.2-1.7L6 21.3c-1.2.8-1.2 2.6 0 3.4l14.8 9.7c1.4.9 3.2-.1 3.2-1.7V13.3z" />
		{/if}
	</svg>
{/snippet}

{#snippet transport(big: boolean)}
	{@const press = 'flex items-center justify-center rounded-full transition-[transform,opacity] duration-150 active:scale-[0.86] active:opacity-60'}
	{@const side = 'flex size-11 shrink-0 items-center justify-center rounded-full transition-[transform,background-color,color] duration-200 active:scale-90'}
	<!-- Shuffle on the left and repeat on the right of the controls, always on screen, as Apple Music
	     has them. On, each sits white on a soft glass disc; off, it stays quiet. Episodes skip them. -->
	<div class="flex items-center {big && episode ? 'justify-center gap-[clamp(28px,13vw,60px)]' : 'justify-between'}">
		{#if episode}
			{#if !big}
				<SpeedPicker class="inline-flex size-11 items-center justify-center rounded-full text-[15px] font-semibold" />
			{/if}
		{:else}
			<button
				type="button"
				onclick={() => (tick(), api.toggleShuffle())}
				aria-label={t(dynamicOn ? 'player.dynamic_shuffle' : 'player.shuffle')}
				aria-pressed={shuffleOn}
				class="{side} {shuffleOn ? 'np-glass text-foreground' : 'text-foreground/50'}"
			>
				<ShuffleMark dynamic={dynamicOn} class="size-[22px]" />
			</button>
		{/if}
		<button
			type="button"
			onclick={() => (tick(), episode ? skipBy(-SKIP_SECS) : api.prevTrack())}
			aria-label={episode ? t('player.skip_back', { seconds: SKIP_SECS }) : t('player.previous')}
			class="{press} size-14"
		>
			{#if episode}
				<HugeiconsIcon icon={GoBackward15SecIcon} strokeWidth={2} class={big ? 'size-[34px]' : 'size-7'} />
			{:else}
				{@render glyph('prev', big ? 'size-[40px]' : 'size-8')}
			{/if}
		</button>
		<button
			type="button"
			onclick={() => (tick(12), api.togglePause())}
			aria-label={playback.paused ? t('player.play') : t('player.pause')}
			data-play-button
			class="{press} {big ? 'size-[72px]' : 'size-14'}"
		>
			{@render glyph(playback.paused ? 'play' : 'pause', big ? 'size-[54px]' : 'size-10')}
		</button>
		<button
			type="button"
			onclick={() => (tick(), episode ? skipBy(SKIP_SECS) : api.nextTrack())}
			aria-label={episode ? t('player.skip_forward', { seconds: SKIP_SECS }) : t('player.next')}
			class="{press} size-14"
		>
			{#if episode}
				<HugeiconsIcon icon={GoForward15SecIcon} strokeWidth={2} class={big ? 'size-[34px]' : 'size-7'} />
			{:else}
				{@render glyph('next', big ? 'size-[40px]' : 'size-8')}
			{/if}
		</button>
		{#if !episode}
			<button
				type="button"
				onclick={() => (tick(), cycleRepeat())}
				aria-label={t('player.repeat_state', { state: repeat === 'off' ? t('player.repeat_off') : repeat === 'one' ? t('player.repeat_one') : t('player.repeat_all') })}
				aria-pressed={repeat !== 'off'}
				class="{side} {repeat !== 'off' ? 'np-glass text-foreground' : 'text-foreground/50'}"
			>
				<HugeiconsIcon icon={RepeatIcon} altIcon={RepeatOne01Icon} showAlt={repeat === 'one'} class="size-[22px]" />
			</button>
		{/if}
	</div>
{/snippet}

{#snippet actions()}
	<!-- Portrait's foot, as Apple Music: the volume, then lyrics, Up Next and comments. Quiet glyphs;
	     the open one turns white on a soft glass disc. -->
	{@const rowBtn = 'flex size-11 items-center justify-center rounded-full transition-[transform,background-color,color] duration-200 active:scale-90'}
	{@const items = [
		{ id: 'lyrics' as const, icon: LyricsIcon, label: t('player.lyrics') },
		{ id: 'queue' as const, icon: Queue01Icon, label: t('player.up_next') },
		...(currentSong && !episode ? [{ id: 'comments' as const, icon: Comment01Icon, label: 'Comments' }] : [])
	]}
	<div class="flex items-center gap-3 px-6 text-foreground/50">
		<HugeiconsIcon icon={VolumeNoneIcon} strokeWidth={2} class="size-[15px] shrink-0" />
		<div
			data-scrub
			class="np-scrub -my-2.5 min-w-0 flex-1 py-2.5"
			use:fingerSlider={{ min: 0, max: 100, value: () => shownVolume, onMove: setVol, onEnd: () => (volDrag = null) }}
		>
		<input
			type="range"
			class="range np-range block w-full"
			style="--pct:{shownVolume}%"
			min="0"
			max="100"
			step="1"
			value={shownVolume}
			oninput={onVolume}
			onchange={() => (volDrag = null)}
			aria-label={t('player.volume')}
		/>
		</div>
		<HugeiconsIcon icon={VolumeHighIcon} strokeWidth={2} class="size-[15px] shrink-0" />
	</div>
	<div class="mt-3 flex items-center justify-between px-10">
		{#each items.slice(0, 1) as it (it.id)}
			{@const on = panel === it.id}
			<button type="button" class="{rowBtn} {on ? 'np-glass text-foreground' : 'text-foreground/55'}" onclick={() => togglePanel(it.id)} aria-label={it.label} aria-pressed={on}>
				<HugeiconsIcon icon={it.icon} strokeWidth={2} class="size-[21px]" />
			</button>
		{/each}
		{#if hasArtistLibrary}
			<button type="button" class="{rowBtn} {panel === 'artist-library' ? 'np-glass text-foreground' : 'text-foreground/55'}" onclick={() => togglePanel('artist-library')} aria-label="Artist songs in your library" title="Artist songs in your library" aria-pressed={panel === 'artist-library'}>
				<HugeiconsIcon icon={MusicNoteSquare02Icon} strokeWidth={2} class="size-[21px]" />
			</button>
		{/if}
		{#each items.slice(1) as it (it.id)}
			{@const on = panel === it.id}
			<button type="button" class="{rowBtn} {on ? 'np-glass text-foreground' : 'text-foreground/55'}" onclick={() => togglePanel(it.id)} aria-label={it.label} aria-pressed={on}>
				<HugeiconsIcon icon={it.icon} strokeWidth={2} class="size-[21px]" />
			</button>
		{/each}
	</div>
{/snippet}

{#snippet toggles()}
	{@const items = [
		{ id: 'lyrics' as const, icon: LyricsIcon, label: t('player.lyrics') },
		...(hasArtistLibrary ? [{ id: 'artist-library' as const, icon: MusicNoteSquare02Icon, label: 'Artist songs in your library' }] : []),
		{ id: 'queue' as const, icon: Queue01Icon, label: t('player.up_next') }
	]}
	<div class="flex items-center justify-between px-6">
		{#each items as it (it.id)}
			{@const on = panel === it.id}
			<button
				type="button"
				onclick={() => togglePanel(it.id)}
				aria-pressed={on}
				aria-label={it.label}
				class="flex h-11 min-w-11 items-center justify-center rounded-full px-3 transition-colors duration-200 {on
					? 'bg-foreground/[0.12] text-foreground'
					: 'text-foreground/60 active:bg-foreground/10'}"
			>
				<HugeiconsIcon icon={it.icon} strokeWidth={on ? 2 : 1.7} class="size-[22px]" />
			</button>
		{/each}
	</div>
{/snippet}

{#snippet panels()}
	{#if panel === 'lyrics'}
		<div data-np-scroll class="absolute inset-0 flex flex-col" transition:fly={{ y: 28, duration: flyMs, easing: cubicOut, opacity: 0 }}>
<div class="phone-lyrics flex min-h-0 flex-1 flex-col [mask-image:linear-gradient(transparent,#000_7%,#000_88%,transparent)]">
				<LyricsView />
			</div>
		</div>
	{:else if panel === 'queue'}
<div data-np-scroll class="phone-queue absolute inset-0 flex flex-col [mask-image:linear-gradient(#000_88%,transparent)]" transition:fly={{ y: 28, duration: flyMs, easing: cubicOut, opacity: 0 }}>
			{#if !landscape && !episode}
				<!-- Shuffle and repeat, where Apple Music keeps them: on top of what plays next. -->
				<div class="flex shrink-0 gap-2.5 px-5 pb-2">
					<button
						type="button"
						onclick={() => (tick(), api.toggleShuffle())}
						aria-pressed={shuffleOn}
						class="flex h-9 flex-1 items-center justify-center gap-2 rounded-[10px] text-[14px] font-semibold transition-colors {shuffleOn ? 'bg-white text-black' : 'np-glass'}"
					>
						<ShuffleMark dynamic={dynamicOn} class="size-[17px]" />{t('player.shuffle')}
					</button>
					<button
						type="button"
						onclick={() => (tick(), cycleRepeat())}
						aria-pressed={repeat !== 'off'}
						class="flex h-9 flex-1 items-center justify-center gap-2 rounded-[10px] text-[14px] font-semibold transition-colors {repeat !== 'off' ? 'bg-white text-black' : 'np-glass'}"
					>
						<HugeiconsIcon icon={RepeatIcon} altIcon={RepeatOne01Icon} showAlt={repeat === 'one'} strokeWidth={2} class="size-[17px]" />{repeat === 'one' ? t('player.repeat_one') : 'Repeat'}
					</button>
				</div>
			{/if}
			<QueueList />
		</div>
	{:else if panel === 'comments'}
		<div data-np-scroll class="phone-comments absolute inset-0 flex flex-col overflow-y-auto px-2 pb-6" transition:fly={{ y: 28, duration: flyMs, easing: cubicOut, opacity: 0 }}>
			<CommentsView />
		</div>
	{:else if panel === 'artist-library' && hasArtistLibrary}
		<ArtistDeviceLibrary onRadio={local ? undefined : artistRadio} />
	{:else if panel === 'artist'}
		<div data-np-scroll class="absolute inset-0 overflow-y-auto px-6 pt-2 pb-6" transition:fly={{ y: 28, duration: flyMs, easing: cubicOut, opacity: 0 }}>
			<div class="flex items-center gap-4">
				<div class="size-[84px] shrink-0 overflow-hidden rounded-full bg-muted ring-1 ring-foreground/10">
					{#if artist?.thumbnail || artist?.avatar}
						<img src={thumb(artist.avatar ?? artist.thumbnail, 240)} alt="" class="h-full w-full object-cover" />
					{/if}
				</div>
				<div class="min-w-0">
					<p class="truncate font-heading text-[24px] leading-tight font-bold">{artist?.name ?? playback.now?.artists}</p>
					{#if artist?.monthlyListeners || artist?.subscribers}
						<p class="mt-0.5 truncate text-[15px] text-foreground/60">{artist.monthlyListeners ?? `${artist.subscribers} subscribers`}</p>
					{/if}
				</div>
			</div>
			{#if artist?.description}
				<p class="mt-5 line-clamp-[8] text-[16px] leading-relaxed text-foreground/80">{artist.description}</p>
			{:else if !artist}
				<div class="mt-6 space-y-2.5">
					{#each [92, 80, 86, 54] as w (w)}<div class="h-4 animate-pulse rounded bg-foreground/10" style="width:{w}%"></div>{/each}
				</div>
			{/if}
			{#if artistId}
				<button
					type="button"
					class="mt-6 h-11 rounded-full bg-foreground/[0.1] px-5 text-[15px] font-semibold active:bg-foreground/15"
					onclick={() => goto(`/artist/${encodeURIComponent(artistId)}`)}
				>
					View artist
				</button>
			{/if}
		</div>
	{/if}
{/snippet}

<!-- svelte-ignore a11y_no_static_element_interactions -- touch gestures; every action also has a button -->
<div
	bind:this={sheet}
	data-phone-np
	role="dialog"
	tabindex="-1"
	aria-modal="true"
	aria-label={t('player.now_playing')}
class="dark absolute inset-0 z-[45] overflow-hidden bg-black text-white"
	style="transform:translateY({sheetY}px);transition:{settle ? 'transform .3s cubic-bezier(.2,0,0,1)' : 'none'};border-radius:{sheetY ? '28px 28px 0 0' : '0'}"
	transition:fly={{ y: '100%', duration: flyMs, easing: cubicOut, opacity: 1 }}
	onintroend={() => (pageCover.player = true)}
	onoutrostart={() => (pageCover.player = false)}
	ontouchstart={gStart}
	ontouchmove={gMove}
	ontouchend={gEnd}
	ontouchcancel={gEnd}
>
<!-- The cover itself, blurred far past recognition and drifting slowly: the soft moving colour
	     Apple Music's player sits in. One composited layer; the motion is a transform only. -->
	{#if srcs[1]}
		{#key srcs[1]}
			<div class="pointer-events-none absolute inset-0 overflow-hidden" transition:fade={{ duration: 700 }}>
				<canvas use:coverWash={srcs[2] ?? srcs[1]} class="np-drift absolute top-1/2 left-1/2 h-[160%] w-[160%]" aria-hidden="true"></canvas>
				<div class="absolute inset-0 bg-black/35"></div>
			</div>
		{/key}
	{/if}
	<!-- The room: the same three layers as the Mac's player view (sideways only now). -->
	{#if appearance.artworkBackground && landscape}
		{#if room.wash}
			{#key room.wash}
				<div
					transition:fade={{ duration: 700 }}
					style="background-image:url({room.wash});background-size:100% 100%;{room.washVars}"
					class="pointer-events-none absolute inset-0 opacity-[min(0.45,var(--wash-light))] dark:opacity-[min(0.6,var(--wash-dark))]"
				></div>
			{/key}
		{/if}
		<div class="pointer-events-none absolute -inset-[15%]" style="background-image:{room.mesh}"></div>
		<div class="pointer-events-none absolute inset-0 bg-[radial-gradient(130%_75%_at_50%_32%,transparent_30%,var(--background)_100%)] opacity-90"></div>
	{/if}

	<div
		class="relative flex h-full flex-col"
		style="padding-top:var(--safe-top);padding-bottom:max(10px, var(--safe-bottom));padding-left:var(--safe-left);padding-right:var(--safe-right)"
	>
{#if !landscape}
			<!-- Portrait: just the grabber, as an iOS sheet. Tap or pull down to put the player away. -->
			<button type="button" onclick={() => (np.open = false)} aria-label={t('player.minimize_player')} class="flex h-9 shrink-0 items-start justify-center pt-2">
				<span class="h-[5px] w-9 rounded-full bg-foreground/35"></span>
			</button>
		{:else}
		<!-- Top: away, where it plays from, the song's menu. -->
		<div class="flex h-12 shrink-0 items-center px-2">
			<button
				type="button"
				onclick={() => (np.open = false)}
				aria-label={t('player.minimize_player')}
				class="flex size-11 items-center justify-center rounded-full text-foreground/80 active:bg-foreground/10"
			>
				<HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} class="size-[26px]" />
			</button>
			<div class="min-w-0 flex-1 text-center leading-tight">
				{#if playback.queue.sourceName}
<p class="text-[11px] font-medium text-foreground/50">{t('player.playing_from')}</p>
					<p class="truncate text-[14px] font-semibold">{playback.queue.sourceName}</p>
				{:else}
					<p class="text-[14px] font-semibold">{t('player.now_playing')}</p>
				{/if}
			</div>
			{#if currentSong && !episode && !landscape}
				<button
					type="button"
					onclick={() => togglePanel('comments')}
					aria-label="Comments"
					aria-pressed={panel === 'comments'}
					class="flex size-11 items-center justify-center rounded-full active:bg-foreground/10 {panel === 'comments' ? 'text-primary' : 'text-foreground/80'}"
				>
					<HugeiconsIcon icon={Comment01Icon} strokeWidth={panel === 'comments' ? 2 : 1.8} class="size-[22px]" />
				</button>
			{/if}
			{#if currentSong}
				<TrackMenu
					song={currentSong}
					linksOnly
					playlistId={playback.queue.sourceId}
					queueIndex={playback.queue.currentIndex}
					onAdd={() => openAddToPlaylist(currentSong!)}
					triggerClass="flex size-11 items-center justify-center rounded-full text-foreground/80 active:bg-foreground/10 [&_svg]:size-[22px]"
				/>
{:else}
				<span class="size-11"></span>
			{/if}
		</div>
		{/if}

		{#if landscape}
			<!-- Sideways: the Mac's layout. -->
			<div class="flex min-h-0 flex-1 gap-6 px-4 pb-1">
				<div class="flex w-[46%] min-w-0 flex-col justify-center gap-2">
					<div class="flex min-h-0 flex-1 items-center gap-4 [container-type:size]">
						{@render cover('min(100cqh, 42cqw)')}
						<div class="min-w-0 flex-1">{@render info()}</div>
					</div>
					{@render scrubber()}
					{@render transport(false)}
				</div>
				<div class="flex min-w-0 flex-1 flex-col">
					<div class="flex shrink-0 justify-end pb-1">{@render toggles()}</div>
					<div class="relative min-h-0 flex-1 overflow-hidden rounded-2xl bg-background/40">
						{@render panels()}
					</div>
				</div>
			</div>
		{:else}
			<!-- The stage: the cover, or a panel over it. A size container, so the cover takes the
			     room it actually has on any phone. -->
			<div class="relative min-h-0 flex-1 [container-type:size]">
				<div
					class="absolute inset-0 flex items-center justify-center transition-[opacity,scale] duration-300 ease-[cubic-bezier(.2,0,0,1)] {panel
						? 'pointer-events-none scale-95 opacity-0'
						: ''}"
				>
{@render cover('min(100cqw - 56px, 100cqh - 8px)')}
				</div>
				{@render panels()}
			</div>
			<div class="shrink-0 px-5 pt-1">
				<!-- The live line under the cover, as on the Mac. Not while the lyrics are open. -->
				{#if appearance.coverLyric}
					<div class="-mt-2 mb-1 text-[16px] transition-opacity duration-200 {panel === 'lyrics' ? 'invisible' : ''}">
						<CoverLyric onopen={() => togglePanel('lyrics')} />
					</div>
				{/if}
{@render info()}
				<div class="mt-4">{@render scrubber()}</div>
				<div class="mt-1">{@render transport(true)}</div>
			</div>
			<div class="shrink-0 pt-2 pb-1">{@render actions()}</div>
		{/if}
	</div>
</div>

<style>
	/* The Mac's lyrics and queue, at the phone's reading distance. Panel-local, so nothing outside
	   this view changes. */
	.phone-lyrics :global(button.font-heading) {
		font-size: 1.6em;
		line-height: 1.25;
	}
	.phone-lyrics :global(.overflow-y-auto) {
		padding-left: 24px;
		padding-right: 24px;
	}
	:global(.np-glass) {
		background: rgb(255 255 255 / 0.14);
		color: #fff;
	}
	.np-drift {
		transform: translate(-50%, -50%);
		animation: np-drift 38s ease-in-out infinite alternate;
		will-change: transform;
	}
	@keyframes np-drift {
		0% { transform: translate(-50%, -50%) rotate(0deg) scale(1); }
		50% { transform: translate(-46%, -53%) rotate(14deg) scale(1.12); }
		100% { transform: translate(-53%, -47%) rotate(-10deg) scale(1.05); }
	}
	@media (prefers-reduced-motion: reduce) {
		.np-drift { animation: none; }
	}
	/* Apple's scrubber: a thin bar, no knob, that thickens under the finger. */
	:global(html[data-phone] input[type='range'].np-range) {
		height: 24px;
		background: transparent;
		-webkit-appearance: none;
		appearance: none;
	}
	:global(html[data-phone] input[type='range'].np-range::-webkit-slider-runnable-track) {
		height: 5px;
		border-radius: 999px;
		background: linear-gradient(to right, rgb(255 255 255 / 0.85) var(--pct), rgb(255 255 255 / 0.22) var(--pct));
		transition: height 0.2s cubic-bezier(0.2, 0, 0, 1);
	}
	.np-scrub {
		touch-action: none;
	}
	.np-scrub input {
		pointer-events: none;
	}
	.np-scrub[data-active] :global(input[type='range'].np-range::-webkit-slider-runnable-track),
	:global(html[data-phone] input[type='range'].np-range:active::-webkit-slider-runnable-track) {
		height: 9px;
		background: linear-gradient(to right, #fff var(--pct), rgb(255 255 255 / 0.3) var(--pct));
	}
	:global(html[data-phone] input[type='range'].np-range::-webkit-slider-thumb) {
		-webkit-appearance: none;
		width: 2px;
		height: 24px;
		opacity: 0;
	}

	.phone-queue :global(.text-xs) {
		font-size: 13px;
	}
	.phone-queue :global(.text-sm) {
		font-size: 15px;
	}
	/* A short phone keeps the room for the cover; the picker still has the suggestions. */
	@media (max-height: 740px) {
		:global(.fit-row) {
			display: none;
		}
	}
</style>
