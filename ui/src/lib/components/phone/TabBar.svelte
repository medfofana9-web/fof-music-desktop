<script lang="ts">
	// The phone's four tabs. The sidebar's first three, then Personal library (see TAB_ROOTS). The
	// active tab takes the accent, the way the sidebar's active row does, with the same icons.
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Home01Icon, Search01Icon, LibraryIcon, HeadphonesIcon } from '@hugeicons/core-free-icons';
	import { t } from '$lib/i18n.svelte';
	import { activeTab, tick } from './phone.svelte';

	const tabs = $derived([
		{ href: '/', label: t('nav.home'), icon: Home01Icon },
		{ href: '/search', label: t('nav.search'), icon: Search01Icon },
		{ href: '/library', label: t('nav.library'), icon: LibraryIcon },
		{ href: '/personal', label: 'Personal', icon: HeadphonesIcon }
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
					? 'text-primary'
					: 'text-muted-foreground active:text-foreground'}"
			>
				<HugeiconsIcon icon={tab.icon} strokeWidth={on ? 2 : 1.6} class="size-[25px]" />
				<span class="text-[11.5px] leading-none font-medium tracking-[0.01em]">{tab.label}</span>
			</a>
		{/each}
	</div>
</nav>
