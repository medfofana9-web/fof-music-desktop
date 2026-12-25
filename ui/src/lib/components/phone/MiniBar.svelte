<script lang="ts">
	// The phone's mini player, floating over the tab bar: what the Mac's player bar is when the
	// player view is closed. Same store, same commands (player.svelte.ts). Tinted by the cover's own
	// colour, like the Mac's "adapt colours to artwork". Tap or swipe up opens Now Playing; swipe
	// sideways skips, the title following the finger.
	import { fade } from 'svelte/transition';
	import TransportGlyph from '../TransportGlyph.svelte';
	import * as api from '$lib/api';
	import { np, playback } from '$lib/player.svelte';
	import { thumb } from '$lib/thumb';
	import { artworkAccent } from '$lib/artcolor';
	import { t } from '$lib/i18n.svelte';
	import { reducedMotion } from '$lib/platform.svelte';
	import LogoMark from '../LogoMark.svelte';
	import StartRing from '../StartRing.svelte';
	import { starting } from '$lib/starting.svelte';
	import { phone, tick } from './phone.svelte';

	// A tapped song shows here from the tap, with a ring until it sounds.
	const soon = $derived(starting.song);
	const now = $derived(soon ? { videoId: soon.video_id, title: soon.title, artists: soon.artists, thumbnail: soon.thumbnail } : playback.now);
	const art = $derived(thumb(now?.thumbnail, 120));
	// YouTube puts "7K views" where a video's artist should be; nobody's name is better than that one.
	const by = $derived(/^[\d.,]+\s*[KMB]?\s+views$/i.test(now?.artists ?? '') ? '' : (now?.artists ?? ''));

	function marquee(node: HTMLElement) {
		const span = node.firstElementChild as HTMLElement;
		const fit = () => {
			const over = span.scrollWidth - node.clientWidth;
			node.toggleAttribute('data-over', over > 4);
			node.style.setProperty('--shift', `${-over - 14}px`);
			node.style.setProperty('--drift', `${Math.max(5, over / 16)}s`);
		};
		const ro = new ResizeObserver(fit);
		ro.observe(node);
		return () => ro.disconnect();
	}

	// The cover's colour, for the tint. Cached by artcolor, so the player and this share one read.
	let tint = $state<string | null>(null);
	$effect(() => {
		const url = art;
		if (!url) return void (tint = null);
		let alive = true;
		artworkAccent(url).then((hex) => alive && (tint = hex));
		return () => (alive = false);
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

{#if now}
	<!-- svelte-ignore a11y_no_static_element_interactions -- the buttons inside are the controls;
	     the surface's tap is the same as the Now Playing button for assistive tech below. -->
	<div
		data-phone-mini
		class="absolute z-30 touch-none select-none {phone.compact ? 'folded' : ''}"
		onpointerdown={down}
		onpointermove={move}
		onpointerup={up}
		onpointercancel={cancel}
		transition:fade={{ duration: 180 }}
	>
		<div
			class="phone-glass relative flex h-full items-center gap-2.5 overflow-hidden rounded-full pr-2 pl-2"
			style={tint ? `--tint:${tint}` : undefined}
		>
			<div
				class="flex min-w-0 flex-1 items-center gap-2.5 {settling ? 'transition-transform duration-200 ease-out' : ''}"
				style="transform:translateX({dx}px);opacity:{1 - Math.min(0.6, Math.abs(dx) / 400)}"
			>
				{#key now.videoId}
					<div class="relative size-[38px] shrink-0 overflow-hidden rounded-full bg-muted" in:fade={{ duration: 220 }}>
						{#if art}
							<img src={art} alt="" class="h-full w-full object-cover {soon ? 'brightness-[.5]' : ''}" draggable="false" />
						{:else}
							<div class="flex h-full w-full items-center justify-center text-muted-foreground/30">
								<LogoMark class="size-3/4" />
							</div>
						{/if}
						{#if soon}<StartRing class="size-[18px]" />{/if}
					</div>
					<div class="min-w-0 flex-1" in:fade={{ duration: 220 }}>
						<div class="marquee text-[14.5px] leading-tight font-semibold" {@attach marquee}><span>{now.title}</span></div>
						{#if !phone.compact && soon}<div class="truncate text-[12.5px] leading-tight text-foreground/55">Starting…</div>{:else if !phone.compact && by}<div class="truncate text-[12.5px] leading-tight text-foreground/55">{by}</div>{/if}
					</div>
				{/key}
			</div>
			<button
				type="button"
				class="flex size-11 shrink-0 items-center justify-center transition-transform duration-150 active:scale-90 active:opacity-60 {phone.compact ? '-mr-1' : ''}"
				onclick={() => (tick(), api.togglePause())}
				aria-label={playback.paused ? t('player.play') : t('player.pause')}
			>
				<TransportGlyph kind={playback.paused ? 'play' : 'pause'} class="size-[23px]" />
			</button>
			{#if !phone.compact}
				<button
					type="button"
					class="-ml-2 flex size-11 shrink-0 items-center justify-center transition-transform duration-150 active:scale-90 active:opacity-60"
					onclick={() => (tick(), api.nextTrack())}
					aria-label={t('player.next')}
				>
					<TransportGlyph kind="next" class="size-[26px]" />
				</button>
			{/if}
			<button type="button" class="sr-only" onclick={() => (np.open = true)}>{t('player.open_player')}</button>
		</div>
	</div>
{/if}

<style>
	[data-phone-mini] {
		left: calc(var(--dock-x) + var(--safe-left));
		right: calc(var(--dock-x) + var(--safe-right));
		bottom: calc(var(--phone-bottom) + var(--mini-gap));
		height: var(--mini-h);
		transition:
			left 0.42s cubic-bezier(0.3, 0.9, 0.25, 1),
			right 0.42s cubic-bezier(0.3, 0.9, 0.25, 1),
			bottom 0.42s cubic-bezier(0.3, 0.9, 0.25, 1);
	}
	[data-phone-mini].folded {
		left: calc(var(--dock-x) + var(--safe-left) + var(--tabbar-h) + 9px);
		right: calc(var(--dock-x) + var(--safe-right) + var(--tabbar-h) + 9px);
		bottom: calc(var(--dock-b) + (var(--tabbar-h) - var(--mini-h)) / 2);
	}
	/* A long title drifts to its end and back, slowly; a short one never moves. */
	.marquee {
		overflow: hidden;
		white-space: nowrap;
	}
	.marquee > span {
		display: inline-block;
		will-change: auto;
	}
	.marquee:global([data-over]) {
		mask-image: linear-gradient(90deg, #000 calc(100% - 14px), transparent);
		-webkit-mask-image: linear-gradient(90deg, #000 calc(100% - 14px), transparent);
	}
	.marquee:global([data-over]) > span {
		animation: drift var(--drift, 9s) ease-in-out 1.5s infinite alternate;
	}
	@keyframes drift {
		0%,
		12% {
			transform: none;
		}
		88%,
		100% {
			transform: translateX(var(--shift, 0));
		}
	}
	@media (prefers-reduced-motion: reduce) {
		[data-phone-mini] {
			transition: none;
		}
		.marquee:global([data-over]) > span {
			animation: none;
		}
	}
</style>
