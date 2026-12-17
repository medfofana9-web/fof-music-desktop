<script lang="ts">
	// The phone's mini player, floating over the tab bar: what the Mac's player bar is when the
	// player view is closed. Same store, same commands (player.svelte.ts). Tinted by the cover's own
	// colour, like the Mac's "adapt colours to artwork". Tap or swipe up opens Now Playing; swipe
	// sideways skips, the title following the finger.
	import { fade } from 'svelte/transition';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { FavouriteIcon, FavouriteFilledIcon } from '@hugeicons/core-free-icons';
	import TransportGlyph from '../TransportGlyph.svelte';
	import * as api from '$lib/api';
	import { np, playback, toggleNowPlayingRating } from '$lib/player.svelte';
	import { thumb } from '$lib/thumb';
	import { artworkAccent } from '$lib/artcolor';
	import { t } from '$lib/i18n.svelte';
	import { reducedMotion } from '$lib/platform.svelte';
	import LogoMark from '../LogoMark.svelte';
	import ExplicitIcon from '../ExplicitIcon.svelte';
	import { tick } from './phone.svelte';

	const art = $derived(thumb(playback.now?.thumbnail, 120));
	const current = $derived.by(() => {
		const cur = playback.queue.items[playback.queue.currentIndex];
		return cur?.video_id === playback.now?.videoId ? cur : null;
	});

	// The heart: the same rating the Mac's player bar toggles. Pops once on a like.
	let justLiked = $state(false);
	function toggleLike() {
		if (playback.rating !== 'like') justLiked = true;
		tick();
		toggleNowPlayingRating();
	}
	const likeable = $derived(!!playback.now && !api.isLocalId(playback.now.videoId));

	// The cover's colour, for the tint. Cached by artcolor, so the player and this share one read.
	let tint = $state<string | null>(null);
	$effect(() => {
		const url = art;
		if (!url) return void (tint = null);
		let alive = true;
		artworkAccent(url).then((hex) => alive && (tint = hex));
		return () => (alive = false);
	});

	// Progress, extrapolated between the backend's ~4 Hz ticks so the line moves every frame rather
	// than in steps. One rAF loop, only while playing and on screen; transform only.
	let bar = $state<HTMLElement | null>(null);
	$effect(() => {
		const el = bar;
		if (!el) return;
		const paused = playback.paused;
		const draw = () => {
			const d = playback.duration;
			const extra = paused ? 0 : ((performance.now() - playback.positionAt) / 1000) * playback.speed;
			const p = d > 0 ? Math.min(1, Math.max(0, (playback.position + (playback.positionAt ? extra : 0)) / d)) : 0;
			el.style.transform = `scaleX(${p})`;
		};
		draw();
		if (paused) return;
		let raf = 0;
		const loop = () => {
			draw();
			raf = requestAnimationFrame(loop);
		};
		raf = requestAnimationFrame(loop);
		return () => cancelAnimationFrame(raf);
	});

	// --- gestures ------------------------------------------------------------------------------
	let dx = $state(0);
	let settling = $state(false);
	let start: { x: number; y: number; t: number; id: number } | null = null;
	let axis: 'x' | 'y' | null = null;

	const isControl = (el: EventTarget | null) => !!(el as Element | null)?.closest?.('button');

	function down(e: PointerEvent) {
		if (isControl(e.target)) return;
		start = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
		axis = null;
		settling = false;
	}
	function move(e: PointerEvent) {
		if (!start || e.pointerId !== start.id) return;
		const mx = e.clientX - start.x;
		const my = e.clientY - start.y;
		if (!axis && Math.hypot(mx, my) > 8) {
			axis = Math.abs(mx) > Math.abs(my) ? 'x' : 'y';
			(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		}
		if (axis === 'x') dx = mx;
	}
	function up(e: PointerEvent) {
		if (!start || e.pointerId !== start.id) return;
		const mx = e.clientX - start.x;
		const my = e.clientY - start.y;
		const fast = performance.now() - start.t < 260;
		start = null;
		if (!axis) {
			np.open = true; // a tap
			return;
		}
		if (axis === 'y') {
			if (my < -24 || (fast && my < -10)) np.open = true;
			return;
		}
		settling = true;
		if (Math.abs(mx) > 70 || (fast && Math.abs(mx) > 30)) {
			tick();
			// Off the edge in the direction of travel; the new track's title arrives from the other
			// side when the queue moves (the {#key} below).
			dx = Math.sign(mx) * 320;
			setTimeout(() => {
				settling = false;
				dx = 0;
				if (mx < 0) api.nextTrack();
				else api.prevTrack();
			}, reducedMotion() ? 0 : 160);
		} else dx = 0;
	}
	function cancel() {
		start = null;
		settling = true;
		dx = 0;
	}
</script>

{#if playback.now}
	<!-- svelte-ignore a11y_no_static_element_interactions -- the buttons inside are the controls;
	     the surface's tap is the same as the Now Playing button for assistive tech below. -->
	<div
		data-phone-mini
		class="absolute z-30 touch-none select-none"
		style="left:calc(8px + var(--safe-left));right:calc(8px + var(--safe-right));bottom:calc(var(--phone-bottom) + var(--mini-gap));height:var(--mini-h)"
		onpointerdown={down}
		onpointermove={move}
		onpointerup={up}
		onpointercancel={cancel}
		transition:fade={{ duration: 180 }}
	>
		<div
			class="relative flex h-full items-center gap-3 overflow-hidden rounded-[14px] pr-1.5 pl-2 shadow-[0_6px_24px_-8px_rgb(0_0_0/0.45)] ring-1 ring-foreground/[0.08]"
			style="background:{tint
				? `color-mix(in oklab, ${tint} 30%, var(--card))`
				: 'var(--card)'};transition:background-color .6s ease"
		>
			<div
				class="flex min-w-0 flex-1 items-center gap-3 {settling ? 'transition-transform duration-200 ease-out' : ''}"
				style="transform:translateX({dx}px);opacity:{1 - Math.min(0.6, Math.abs(dx) / 400)}"
			>
				{#key playback.now.videoId}
					<div class="size-[42px] shrink-0 overflow-hidden rounded-[8px] bg-muted" in:fade={{ duration: 220 }}>
						{#if art}
							<img src={art} alt="" class="h-full w-full object-cover" draggable="false" />
						{:else}
							<div class="flex h-full w-full items-center justify-center text-muted-foreground/30">
								<LogoMark class="size-3/4" />
							</div>
						{/if}
					</div>
					<div class="min-w-0 flex-1" in:fade={{ duration: 220 }}>
						<div class="flex min-w-0 items-center gap-1.5">
							<span class="truncate text-[15px] leading-tight font-semibold">{playback.now.title}</span>
							{#if current?.explicit}<ExplicitIcon class="size-3.5 shrink-0 text-muted-foreground" />{/if}
						</div>
						<div class="truncate text-[13.5px] leading-tight text-foreground/60">{playback.now.artists}</div>
					</div>
				{/key}
			</div>
			{#if likeable}
				<button
					type="button"
					class="-mr-1.5 flex size-11 shrink-0 items-center justify-center transition-transform duration-150 active:scale-90 active:opacity-60"
					onclick={toggleLike}
					aria-label={t('common.like')}
					aria-pressed={playback.rating === 'like'}
				>
					<span class="inline-flex" class:animate-heart-pop={justLiked} onanimationend={() => (justLiked = false)}>
						<HugeiconsIcon
							icon={FavouriteIcon}
							altIcon={FavouriteFilledIcon}
							showAlt={playback.rating === 'like'}
							class="size-[23px] {playback.rating === 'like' ? 'text-primary' : 'text-foreground/75'}"
						/>
					</span>
				</button>
			{/if}
			<button
				type="button"
				class="flex size-11 shrink-0 items-center justify-center transition-transform duration-150 active:scale-90 active:opacity-60"
				onclick={() => (tick(), api.togglePause())}
				aria-label={playback.paused ? t('player.play') : t('player.pause')}
			>
				<TransportGlyph kind={playback.paused ? 'play' : 'pause'} class="size-[25px]" />
			</button>
			<button
				type="button"
				class="-ml-1.5 flex size-11 shrink-0 items-center justify-center transition-transform duration-150 active:scale-90 active:opacity-60"
				onclick={() => (tick(), api.nextTrack())}
				aria-label={t('player.next')}
			>
				<TransportGlyph kind="next" class="size-[27px]" />
			</button>
			<button type="button" class="sr-only" onclick={() => (np.open = true)}>{t('player.open_player')}</button>
			<!-- Progress: a hairline along the bottom edge, the accent over a faint track. -->
			<div class="pointer-events-none absolute inset-x-3 bottom-0 h-[2px] overflow-hidden rounded-full bg-foreground/10">
				<div bind:this={bar} class="h-full origin-left bg-primary will-change-transform" style="transform:scaleX(0)"></div>
			</div>
		</div>
	</div>
{/if}
