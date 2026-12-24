<script lang="ts">
	// The iPhone app's frame (docs/IOS.md): a slim header, the routed page in one scroller, the mini
	// player over a tab bar, the drawer, and Now Playing over all of it. The pages themselves are the
	// Mac's own routes; this only decides where they sit. Safe-area aware on every edge.
	import type { Snippet } from 'svelte';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { afterNavigate } from '$app/navigation';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { ArrowLeft01Icon } from '@hugeicons/core-free-icons';
	import { auth, np, playback, ui } from '$lib/player.svelte';
	import { thumb } from '$lib/thumb';
	import { t } from '$lib/i18n.svelte';
	import { installLongPress } from '$lib/longpress';
	import { reducedMotion } from '$lib/platform.svelte';
	import LogoMark from '../LogoMark.svelte';
	import TabBar from './TabBar.svelte';
	import MiniBar from './MiniBar.svelte';
	import Drawer from './Drawer.svelte';
	import PhoneNowPlaying from './PhoneNowPlaying.svelte';
	import ListenView from '../ListenView.svelte';
	import { goBack, isRootPath, normal, phone } from './phone.svelte';
	import { pageArrive } from '$lib/motion';

	let {
		children,
		scroller = $bindable(null)
	}: { children: Snippet; scroller?: HTMLElement | null } = $props();

	onMount(() => installLongPress(document));
	onMount(() => {
		const mark = (dead: boolean) => (e: Event) => {
			if (e.target instanceof HTMLImageElement) e.target.toggleAttribute('data-dead', dead);
		};
		const [bad, good] = [mark(true), mark(false)];
		document.addEventListener('error', bad, true);
		document.addEventListener('load', good, true);
		return () => {
			document.removeEventListener('error', bad, true);
			document.removeEventListener('load', good, true);
		};
	});

	// With the keyboard up, iOS slides the whole page up to the focused field, fixed or not, and the
	// page's title ends up under the clock. The frame follows what is actually visible instead, so the
	// header stays below the status bar and the list scrolls in the space above the keyboard.
	let kb = $state<{ top: number; height: number } | null>(null);
	onMount(() => {
		const vv = window.visualViewport;
		if (!vv) return;
		const fit = () => {
			const up = window.innerHeight - vv.height > 120;
			kb = up ? { top: Math.max(0, vv.offsetTop), height: vv.height } : null;
		};
		vv.addEventListener('resize', fit, { passive: true });
		vv.addEventListener('scroll', fit, { passive: true });
		return () => {
			vv.removeEventListener('resize', fit);
			vv.removeEventListener('scroll', fit);
		};
	});

	const path = $derived(normal(page.url.pathname));
	// A page inside a tab (Library ▸ Songs) is pushed: a way back, not the avatar.
	const root = $derived(isRootPath(path) && !phone.back);
	const back = () => (phone.back ? phone.back() : goBack());
	const TITLES: Record<string, () => string> = {
		'/': () => t('nav.home'),
		'/search': () => t('nav.search'),
		'/library': () => t('nav.library'),
		'/stats': () => t('nav.stats'),
		'/foryou': () => 'For You',
		'/personal': () => 'Personal library',
		'/history': () => t('nav.history')
	};

	// The header's title fades in once the page's own big title has scrolled away, as iOS large
	// titles do. Pushed pages borrow their <h1>, read once when it is needed.
	let scrolled = $state(false);
	// The bar gains its surface with the first few pixels, so nothing ever slides up behind the clock.
	let under = $state(false);
	let lastTop = 0;
	let run = 0;
	let borrowed = $state('');
	// Captured, so a page that scrolls its own list (a playlist) counts as well as <main> itself.
	function onScroll(e?: Event) {
		const el = (e?.target as HTMLElement | null) ?? scroller;
		if (el !== scroller && el instanceof HTMLElement && el.clientHeight < (scroller?.clientHeight ?? 0) * 0.6) return;
		const top = (el as HTMLElement | null)?.scrollTop ?? 0;
		under = top > 4;
		// The tabs fold after a deliberate scroll down and come back with one up, or near the top.
		const step = top - lastTop;
		lastTop = top;
		run = Math.sign(step) === Math.sign(run) ? run + step : step;
		if (top < 40 || run < -36) phone.compact = false;
		else if (run > 28 && Math.abs(step) < 400) phone.compact = true;
		const s = top > 44;
		if (s === scrolled) return;
		scrolled = s;
		if (s && !TITLES[path]) {
			borrowed = scroller?.querySelector('h1')?.textContent?.trim() ?? '';
		}
	}
	afterNavigate((nav) => {
		if (scroller && nav.from?.url?.pathname !== nav.to?.url?.pathname) pageArrive(scroller);
		scrolled = false;
		under = false;
		lastTop = run = 0;
		phone.compact = false;
		borrowed = '';
		phone.drawer = false;
		requestAnimationFrame(() => onScroll());
	});
	const title = $derived(phone.title || (TITLES[path]?.() ?? borrowed));

	// --- left edge: back on a pushed page, the drawer on a top-level one ------------------------
	// The page follows the finger on the way back; the drawer follows it on the way in.
	let edge: { x: number; y: number; axis: null | 'x' | 'y' } | null = null;
	let pull = $state(0);
	let drawerDrag = $state(0);
	const EDGE_PX = 26;
	function edgeStart(e: TouchEvent) {
		const x = e.touches[0].clientX;
		if (np.open || phone.drawer || x > EDGE_PX) return void (edge = null);
		edge = { x, y: e.touches[0].clientY, axis: null };
	}
	function edgeMove(e: TouchEvent) {
		if (!edge) return;
		const mx = e.touches[0].clientX - edge.x;
		const my = e.touches[0].clientY - edge.y;
		if (!edge.axis && Math.hypot(mx, my) > 8) edge.axis = mx > Math.abs(my) ? 'x' : 'y';
		if (edge.axis !== 'x') return;
		pull = Math.max(0, mx);
	}
	function edgeEnd() {
		if (edge?.axis === 'x') {
			if (root) {
				if (pull > 50) phone.drawer = true;
			} else if (pull > 90) back();
		}
		edge = null;
		pull = 0;
	}
	const motion = $derived(reducedMotion() ? 'none' : 'transform .3s cubic-bezier(.2,0,0,1)');
	const pageShift = $derived(!root && pull ? Math.min(pull * 0.9, 360) : 0);
	const avatar = $derived(auth.account?.signedIn ? auth.account.thumbnail : null);
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -- the edge swipe; back and the drawer are
     also buttons in the header -->
<div
	data-app-shell
	data-phone-shell
	class="fixed inset-0 overflow-hidden bg-background text-foreground"
	style:top={kb ? `${kb.top}px` : null}
	style:bottom={kb ? 'auto' : null}
	style:height={kb ? `${kb.height}px` : null}
	ontouchstart={edgeStart}
	ontouchmove={edgeMove}
	ontouchend={edgeEnd}
	ontouchcancel={edgeEnd}
>
	<div
		class="absolute inset-0 flex flex-col"
		style="transform:translateX({pageShift}px);transition:{pull ? 'none' : motion}"
	>
		<!-- Header: the drawer (as your avatar, the Mac's account chip) or back, and the page's title
		     once its own has scrolled away. -->
		<!-- Over the page, not above it: a page's artwork wash reaches the top of the screen, and the
		     bar only gains a surface once the page has scrolled under it. -->
		<header
			data-phone-header
			class="absolute inset-x-0 top-0 z-30 transition-[background-color,box-shadow] duration-200 {under
				? 'bg-background/[0.88] backdrop-blur-xl'
				: ''} {scrolled ? 'shadow-[0_0.5px_0_var(--border)]' : ''}"
			style="padding-top:var(--safe-top);padding-left:var(--safe-left);padding-right:var(--safe-right)"
		>
			<div class="relative flex h-[var(--phone-header-h)] items-center px-2">
				{#if root}
					<button
						type="button"
						onclick={() => (phone.drawer = true)}
						aria-label="Menu"
						class="absolute right-3 flex size-11 items-center justify-center rounded-full transition-opacity duration-200 active:opacity-60"
					>
						<span class="size-[32px] overflow-hidden rounded-full bg-muted ring-1 ring-foreground/10">
							{#if avatar}
								<img src={thumb(avatar, 96)} alt="" class="h-full w-full object-cover" />
							{:else}
								<span class="flex h-full w-full items-center justify-center bg-primary/15 text-primary">
									<LogoMark class="size-[70%]" />
								</span>
							{/if}
						</span>
					</button>
				{:else}
					<button
						type="button"
						onclick={back}
						aria-label={t('common.back')}
						class="-ml-1 flex h-11 items-center gap-0.5 rounded-full pr-3 pl-1 text-primary active:opacity-60"
					>
						<HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2.2} class="size-[26px]" />
					</button>
				{/if}
				<div class="pointer-events-none absolute inset-x-16 flex justify-center">
					{#if true}
						<span
							class="truncate font-heading text-[17px] font-semibold transition-opacity duration-200 {scrolled
								? 'opacity-100'
								: 'opacity-0'}"
						>
							{title}
						</span>
					{/if}
				</div>
			</div>
		</header>

		<main
			data-app-main
			data-root={root || undefined}
			bind:this={scroller}
			onscrollcapture={onScroll}
			class="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-y-contain"
			style="padding-top:calc(var(--safe-top) + var(--phone-header-h));padding-left:var(--safe-left);padding-right:var(--safe-right);padding-bottom:calc(var(--phone-bottom) + {playback.now
				? 'var(--mini-h) + var(--mini-gap) * 2'
				: '0px'} + 16px)"
		>
			{#key `${auth.epoch}:${ui.epoch}`}
				{@render children()}
			{/key}
		</main>
	</div>

	<MiniBar />
	<TabBar />
	<Drawer bind:drag={drawerDrag} />
	{#if np.open && playback.now}<PhoneNowPlaying />{/if}
	<!-- Listen's sheet sits over everything, the tab bar included. -->
	<ListenView />
</div>
