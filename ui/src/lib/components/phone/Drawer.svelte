<script lang="ts">
	// The Mac sidebar, as a drawer: same wordmark and theme switch at the top, the same destinations
	// in the same order, New playlist, then every playlist (pinned first, then by last played, the one
	// playing in the accent). Opened from the header's avatar or a swipe in from the left edge.
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { fade } from 'svelte/transition';
	import { toggleMode } from 'mode-watcher';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		Home01Icon,
		Search01Icon,
		LibraryIcon,
		Chart02Icon,
		SparklesIcon,
		HeadphonesIcon,
		Settings01Icon,
		Sun01Icon,
		Moon02Icon,
		Add01Icon,
		PinIcon,
		ListRestartIcon,
		VolumeHighIcon,
		UserGroup02Icon,
		Link04Icon,
		Clock01Icon,
		Quran01Icon,
		SunriseIcon,
		PodcastIcon,
		Moon01Icon,
		Car01Icon,
		Download04Icon
	} from '@hugeicons/core-free-icons';
	import { ON_REPEAT_ID, type BrowseItem } from '$lib/api';
	import { thumb } from '$lib/thumb';
	import { library, personal, playback, ui, openNewPlaylist, auth } from '$lib/player.svelte';
	import { mergeSaved, orderLibrary } from '$lib/personal';
	import { lt } from '$lib/lt.svelte';
	import { t } from '$lib/i18n.svelte';
	import { reducedMotion } from '$lib/platform.svelte';
	import LogoMark from '../LogoMark.svelte';
	import PlaylistMenu from '../PlaylistMenu.svelte';
	import AccountMenu from '../AccountMenu.svelte';
	import { phone } from './phone.svelte';

	let { drag = $bindable(0) }: { drag?: number } = $props();

	const playlists = $derived(orderLibrary(mergeSaved(personal, library.items, 'playlist'), personal));
	const pinnedCount = $derived(playlists.filter((p) => personal.pins.includes(p.id)).length);
	const playingFrom = $derived.by(() => {
		const q = playback.queue;
		const current = q.items[q.currentIndex];
		return current && !current.autoplay ? q.sourceId : null;
	});
	const rowSubtitle = (s?: string) =>
		s
			?.split('•')
			.map((p) => p.trim())
			.filter((p) => /\d/.test(p))
			.at(-1) ?? s;
	const hrefOf = (item: BrowseItem) =>
		item.kind === 'album'
			? `/album/${encodeURIComponent(item.id)}`
			: item.kind === 'artist'
				? `/artist/${encodeURIComponent(item.id)}`
				: `/playlist/${encodeURIComponent(item.id)}`;

	const nav = $derived([
		{ href: '/', label: t('nav.home'), icon: Home01Icon },
		{ href: '/foryou', label: 'For You', icon: SparklesIcon },
		{ href: '/search', label: t('nav.search'), icon: Search01Icon },
		{ href: '/library', label: t('nav.library'), icon: LibraryIcon },
		{ href: '/stats', label: t('nav.stats'), icon: Chart02Icon },
		{ href: '/personal', label: 'Personal library', icon: HeadphonesIcon },
		{ href: '/history', label: t('nav.history'), icon: Clock01Icon }
	]);
	const fofNav = [
		{ href: '/fof/quran', label: 'Quran', icon: Quran01Icon },
		{ href: '/fof/prayers', label: 'Prayer times', icon: SunriseIcon },
		{ href: '/fof/podcasts', label: 'Podcasts', icon: PodcastIcon },
		{ href: '/fof/sleep', label: 'Sleep', icon: Moon01Icon },
		{ href: '/fof/drive', label: 'Drive mode', icon: Car01Icon },
		{ href: '/fof/downloads', label: 'Downloads', icon: Download04Icon }
	];
	const isActive = (href: string) =>
		href === '/' ? page.url.pathname === '/' : page.url.pathname.startsWith(href);

	const close = () => (phone.drawer = false);
	function go(href: string) {
		close();
		goto(href);
	}

	// Swipe left on the drawer to close it; it follows the finger.
	let sx = 0;
	let sy = 0;
	let tracking: 'x' | 'y' | null | false = false;
	function down(e: TouchEvent) {
		sx = e.touches[0].clientX;
		sy = e.touches[0].clientY;
		tracking = null;
	}
	function move(e: TouchEvent) {
		if (tracking === false) return;
		const mx = e.touches[0].clientX - sx;
		const my = e.touches[0].clientY - sy;
		if (tracking === null && Math.hypot(mx, my) > 8) tracking = Math.abs(mx) > Math.abs(my) ? 'x' : 'y';
		if (tracking === 'x') drag = Math.min(0, mx);
	}
	function up() {
		if (tracking === 'x' && drag < -70) close();
		drag = 0;
		tracking = false;
	}
	const open = $derived(phone.drawer);
	const motion = $derived(reducedMotion() ? 'none' : 'transform .34s cubic-bezier(.2,0,0,1)');
</script>

{#if open}
	<button
		type="button"
		aria-label={t('common.close')}
		class="absolute inset-0 z-40 bg-black/45"
		transition:fade={{ duration: 220 }}
		onclick={close}
	></button>
{/if}
<aside
	data-phone-drawer
	aria-hidden={!open}
	inert={!open}
	class="absolute inset-y-0 left-0 z-50 flex w-[min(84vw,340px)] flex-col bg-sidebar text-sidebar-foreground shadow-2xl"
	style="transform:translateX({open ? `${drag}px` : '-105%'});transition:{drag ? 'none' : motion};padding-top:var(--safe-top);padding-bottom:var(--safe-bottom);padding-left:var(--safe-left)"
	ontouchstart={down}
	ontouchmove={move}
	ontouchend={up}
>
	<div class="flex items-center justify-between px-5 pt-3 pb-2">
		<span class="font-heading text-[22px] font-bold tracking-tight">FOF Music</span>
		<button
			type="button"
			class="flex size-11 items-center justify-center rounded-full text-sidebar-foreground/80 active:bg-sidebar-accent"
			onclick={toggleMode}
			aria-label={t('a11y.toggle_theme')}
		>
			<HugeiconsIcon icon={Sun01Icon} strokeWidth={2} class="size-5 dark:hidden" />
			<HugeiconsIcon icon={Moon02Icon} strokeWidth={2} class="hidden size-5 dark:block" />
		</button>
	</div>
	<div class="flex items-center gap-2 px-4 pb-2 [&_button]:min-h-11">
		<AccountMenu />
		<span class="min-w-0 truncate text-[15px] font-medium">
			{auth.account?.signedIn ? (auth.account.name ?? t('nav.account')) : t('nav.sign_in')}
		</span>
	</div>

	<div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-6">
		<nav class="flex flex-col gap-0.5">
			{#each nav as n (n.href)}
				<button
					type="button"
					onclick={() => go(n.href)}
					class="relative flex h-12 items-center gap-4 rounded-xl px-3 text-[16px] font-medium {isActive(n.href)
						? 'bg-primary/10 text-primary'
						: 'text-sidebar-foreground/85 active:bg-sidebar-accent'}"
				>
					{#if isActive(n.href)}
						<span class="absolute top-1/2 left-0 h-5 w-1 -translate-y-1/2 rounded-r-full bg-primary"></span>
					{/if}
					<HugeiconsIcon icon={n.icon} class="size-[22px] shrink-0" />
					{n.label}
				</button>
			{/each}
			<button
				type="button"
				onclick={() => (close(), (ui.ltOpen = true))}
				class="flex h-12 items-center gap-4 rounded-xl px-3 text-[16px] font-medium active:bg-sidebar-accent {lt.role !== 'none'
					? 'text-primary'
					: 'text-sidebar-foreground/85'}"
			>
				<HugeiconsIcon icon={UserGroup02Icon} class="size-[22px] shrink-0" />
				{t('nav.listen_together')}
			</button>
			<button
				type="button"
				onclick={() => (close(), (ui.linkOpen = true))}
				class="flex h-12 items-center gap-4 rounded-xl px-3 text-[16px] font-medium text-sidebar-foreground/85 active:bg-sidebar-accent"
			>
				<HugeiconsIcon icon={Link04Icon} class="size-[22px] shrink-0" />
				{t('dialogs.link.title')}
			</button>
			<button
				type="button"
				onclick={() => (close(), (ui.settingsOpen = true))}
				class="flex h-12 items-center gap-4 rounded-xl px-3 text-[16px] font-medium text-sidebar-foreground/85 active:bg-sidebar-accent"
			>
				<HugeiconsIcon icon={Settings01Icon} class="size-[22px] shrink-0" />
				{t('nav.settings')}
			</button>
		</nav>

		<!-- FOF's own: the web app's sections, rebuilt for the phone (routes/fof/). -->
		<div class="mt-3 border-t border-sidebar-border pt-3">
			<p class="px-3 pb-1 text-[12px] font-semibold tracking-[0.14em] text-sidebar-foreground/50 uppercase">FOF</p>
			<nav class="flex flex-col gap-0.5">
				{#each fofNav as n (n.href)}
					<button
						type="button"
						onclick={() => go(n.href)}
						class="flex h-11 items-center gap-4 rounded-xl px-3 text-[16px] font-medium {isActive(n.href) ? 'bg-primary/10 text-primary' : 'text-sidebar-foreground/85 active:bg-sidebar-accent'}"
					>
						<HugeiconsIcon icon={n.icon} class="size-[22px] shrink-0" />
						{n.label}
					</button>
				{/each}
			</nav>
		</div>

		<div class="mt-3 border-t border-sidebar-border pt-4">
			<button
				type="button"
				onclick={() => (close(), openNewPlaylist())}
				class="mb-2 flex h-11 w-full items-center justify-center gap-2 rounded-full border border-sidebar-border text-[15px] font-medium active:bg-sidebar-accent"
			>
				<HugeiconsIcon icon={Add01Icon} class="size-[18px]" />
				{t('nav.new_playlist')}
			</button>
			{#each playlists as pl, i (pl.id)}
				{@const current = playingFrom === pl.id}
				<div class="relative" data-ctx>
					<a
						href={hrefOf(pl)}
						onclick={(e) => (e.preventDefault(), go(hrefOf(pl)))}
						class="flex items-center gap-3 rounded-xl py-1.5 pr-11 pl-2 active:bg-sidebar-accent"
					>
						<div class="relative size-12 shrink-0 overflow-hidden bg-muted {pl.kind === 'artist' ? 'rounded-full' : 'rounded-lg'}">
							{#if pl.thumbnail && pl.id !== ON_REPEAT_ID}
								<img src={thumb(pl.thumbnail, 96)} alt="" class="h-full w-full object-cover" loading="lazy" />
							{:else}
								<div class="flex h-full w-full items-center justify-center {pl.id === ON_REPEAT_ID ? 'bg-primary/10 text-primary' : 'text-muted-foreground/20'}">
									{#if pl.id === ON_REPEAT_ID}<HugeiconsIcon icon={ListRestartIcon} class="size-6" />{:else}<LogoMark class="size-3/4" />{/if}
								</div>
							{/if}
						</div>
						{#if personal.pins.includes(pl.id)}
							<span class="absolute top-1 left-10 z-10 flex size-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow">
								<HugeiconsIcon icon={PinIcon} class="size-2.5" />
							</span>
						{/if}
						<div class="min-w-0 flex-1">
							<div class="truncate text-[15.5px] font-medium {current ? 'text-primary' : ''}">{pl.title}</div>
							{#if pl.subtitle}
								<div class="truncate text-[13px] text-muted-foreground">{rowSubtitle(pl.subtitle)}</div>
							{/if}
						</div>
						{#if current && !playback.paused}
							<HugeiconsIcon icon={VolumeHighIcon} class="size-4 shrink-0 text-primary" />
						{/if}
					</a>
					<div class="absolute inset-y-0 right-0 flex items-center">
						<PlaylistMenu
							item={pl}
							triggerClass="flex size-11 items-center justify-center rounded-full text-muted-foreground active:bg-sidebar-accent"
						/>
					</div>
				</div>
				{#if pinnedCount && i === pinnedCount - 1}
					<div class="mx-3 my-1.5 h-px bg-sidebar-border"></div>
				{/if}
			{:else}
				{#if library.loading}<p class="px-3 py-2 text-[14px] text-muted-foreground">{t('common.loading')}</p>{/if}
			{/each}
		</div>
	</div>
</aside>
