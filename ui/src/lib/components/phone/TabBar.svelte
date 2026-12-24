<script lang="ts">
	// The phone's tabs, floating over the page: Home, For You and Library in one glass capsule, Search
	// beside it. Scrolling down folds the capsule to the tab you are on and the player slides in between
	// (MiniBar), so the page gets the room; scrolling up brings both back.
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Home01Icon, Search01Icon, LibraryIcon, SparklesIcon } from '@hugeicons/core-free-icons';
	import { playback } from '$lib/player.svelte';
	import { t } from '$lib/i18n.svelte';
	import { activeTab, phone, tick } from './phone.svelte';

	const tabs = $derived([
		{ href: '/', label: t('nav.home'), icon: Home01Icon },
		{ href: '/foryou', label: 'For You', icon: SparklesIcon },
		{ href: '/library', label: t('nav.library'), icon: LibraryIcon }
	]);
	const current = $derived(activeTab(page.url.pathname));
	const folded = $derived(phone.compact && !!playback.now);
	/** The one the folded capsule shows; on Search it is Home, the way back. */
	const lead = $derived(current === '/search' ? '/' : current);

	// Tapping the tab you are on scrolls its page back to the top (and Search focuses its field),
	// as every iOS tab bar does.
	function tap(e: MouseEvent, href: string) {
		e.preventDefault();
		tick();
		if (folded && href !== '/search' && current !== '/search') return void (phone.compact = false);
		if (current === href && page.url.pathname === href) {
			const main = document.querySelector<HTMLElement>('[data-app-main]');
			if (main && main.scrollTop > 0) main.scrollTo({ top: 0, behavior: 'smooth' });
			else if (href === '/search') document.querySelector<HTMLInputElement>('#search-form input')?.focus();
			else phone.back?.();
			return;
		}
		goto(href);
	}
</script>

<div data-phone-fade class="pointer-events-none absolute inset-x-0 bottom-0 z-20"></div>
<nav data-phone-tabbar aria-label="Tabs" class="absolute z-30">
	<div class="phone-glass capsule {folded ? 'folded' : ''}">
		{#each tabs as tab (tab.href)}
			{@const on = current === tab.href}
			<a
				href={tab.href}
				onclick={(e) => tap(e, tab.href)}
				aria-current={on ? 'page' : undefined}
				aria-label={tab.label}
				tabindex={folded && tab.href !== lead ? -1 : undefined}
				class="tab {on ? 'on' : ''} {tab.href === lead ? 'lead' : ''}"
			>
				<HugeiconsIcon icon={tab.icon} class="size-[24px] shrink-0" />
				<span class="label">{tab.label}</span>
			</a>
		{/each}
	</div>
	<a
		href="/search"
		onclick={(e) => tap(e, '/search')}
		aria-current={current === '/search' ? 'page' : undefined}
		aria-label={t('nav.search')}
		class="phone-glass round {current === '/search' ? 'on' : ''}"
	>
		<HugeiconsIcon icon={Search01Icon} class="size-[24px]" />
	</a>
</nav>

<style>
	nav {
		left: calc(var(--dock-x) + var(--safe-left));
		right: calc(var(--dock-x) + var(--safe-right));
		bottom: var(--dock-b);
		height: var(--tabbar-h);
		pointer-events: none;
	}
	.capsule {
		position: absolute;
		inset: 0 calc(var(--tabbar-h) + 10px) 0 0;
		display: flex;
		padding: 4px;
		overflow: hidden;
		border-radius: 999px;
		pointer-events: auto;
		transition: right 0.42s cubic-bezier(0.3, 0.9, 0.25, 1);
	}
	.capsule.folded {
		right: calc(100% - var(--tabbar-h));
	}
	.tab {
		display: flex;
		flex: 1 1 0;
		min-width: 0;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		overflow: hidden;
		border-radius: 999px;
		color: color-mix(in oklab, var(--foreground) 88%, transparent);
		transition:
			flex-grow 0.42s cubic-bezier(0.3, 0.9, 0.25, 1),
			opacity 0.2s ease,
			background-color 0.25s ease;
	}
	.tab.on {
		color: #ff4a62;
		background: color-mix(in oklab, var(--foreground) 10%, transparent);
	}
	.tab:active,
	.round:active {
		opacity: 0.6;
	}
	.label {
		max-height: 14px;
		margin-top: 2px;
		overflow: hidden;
		font-size: 10.5px;
		font-weight: 600;
		line-height: 14px;
		white-space: nowrap;
		transition:
			max-height 0.3s ease,
			margin 0.3s ease,
			opacity 0.15s ease;
	}
	.folded .tab {
		flex-grow: 0.0001;
		opacity: 0;
		pointer-events: none;
	}
	.folded .tab.lead {
		flex-grow: 1;
		opacity: 1;
		pointer-events: auto;
		background: transparent;
	}
	.folded .label {
		max-height: 0;
		margin-top: 0;
		opacity: 0;
	}
	.round {
		position: absolute;
		right: 0;
		top: 0;
		display: flex;
		width: var(--tabbar-h);
		height: var(--tabbar-h);
		align-items: center;
		justify-content: center;
		border-radius: 999px;
		pointer-events: auto;
	}
	.round.on {
		color: #ff4a62;
	}
	[data-phone-fade] {
		height: calc(var(--phone-bottom) + var(--mini-h) + 26px);
		background: linear-gradient(transparent, color-mix(in oklab, var(--background) 92%, transparent) 46%, var(--background) 70%);
	}
	@media (prefers-reduced-motion: reduce) {
		.capsule,
		.tab,
		.label {
			transition: none;
		}
	}
</style>
