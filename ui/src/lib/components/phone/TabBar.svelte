<script lang="ts">
	// The phone's four tabs, as Apple Music lays them out: Home, For You, Library, Search (see
	// TAB_ROOTS). The active one is white; the rest are quiet grey.
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Home01Icon, Search01Icon, LibraryIcon, SparklesIcon } from '@hugeicons/core-free-icons';
	import { t } from '$lib/i18n.svelte';
	import { activeTab, tick } from './phone.svelte';

	const tabs = $derived([
		{ href: '/', label: t('nav.home'), icon: Home01Icon },
		{ href: '/foryou', label: 'For You', icon: SparklesIcon },
		{ href: '/library', label: t('nav.library'), icon: LibraryIcon },
		{ href: '/search', label: t('nav.search'), icon: Search01Icon }
	]);
	const current = $derived(activeTab(page.url.pathname));

	// Tapping the tab you are on scrolls its page back to the top (and Search focuses its field),
	// as every iOS tab bar does.
	function tap(e: MouseEvent, href: string) {
		e.preventDefault();
		tick();
		if (current === href && page.url.pathname === href) {
			const main = document.querySelector<HTMLElement>('[data-app-main]');
			if (main && main.scrollTop > 0) main.scrollTo({ top: 0, behavior: 'smooth' });
			else if (href === '/search')
				document.querySelector<HTMLInputElement>('#search-form input')?.focus();
			return;
		}
		goto(href);
	}
</script>

<nav
	data-phone-tabbar
	aria-label="Tabs"
	class="absolute inset-x-0 bottom-0 z-30 border-t border-foreground/[0.07] bg-background/[0.86] backdrop-blur-2xl backdrop-saturate-150"
	style="padding-bottom:var(--safe-bottom);padding-left:var(--safe-left);padding-right:var(--safe-right)"
>
	<div class="grid h-[var(--tabbar-h)] grid-cols-4">
		{#each tabs as tab (tab.href)}
			{@const on = current === tab.href}
			<a
				href={tab.href}
				onclick={(e) => tap(e, tab.href)}
				aria-current={on ? 'page' : undefined}
				class="flex flex-col items-center justify-center gap-[3px] pt-1 transition-colors duration-200 {on
					? 'text-foreground'
					: 'text-foreground/45 active:text-foreground/70'}"
			>
				<HugeiconsIcon icon={tab.icon} strokeWidth={on ? 2.1 : 1.8} class="size-[24px]" />
				<span class="text-[10.5px] leading-none font-medium">{tab.label}</span>
			</a>
		{/each}
	</div>
</nav>
