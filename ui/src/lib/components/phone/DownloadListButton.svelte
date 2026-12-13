<script lang="ts">
	// iPhone only: Download for a whole playlist or album, on its page. Not kept: an arrow. Being read:
	// a spinner. Kept: a ring that fills as songs land, "894 of 895" beside it, and a tap offers
	// Remove download. YouTube Music songs only (fof/ytOffline.svelte.ts).
	import { fade, fly } from 'svelte/transition';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Download04Icon } from '@hugeicons/core-free-icons';
	import { toast } from '$lib/player.svelte';
	import { portal } from './fof/portal';
	import { yt, collectionOf, downloadList, removeList, retryFailed } from '$lib/fof/ytOffline.svelte';

	// `caption`: the line under the page's buttons instead ("Downloading · 894 of 895"), since the
	// button itself is a round icon there.
	let { id, kind, title, subtitle = '', thumbnail = '', caption = false }: { id: string; kind: 'playlist' | 'album'; title: string; subtitle?: string; thumbnail?: string; caption?: boolean } = $props();

	const c = $derived(collectionOf(id));
	const busy = $derived(!!yt.fetching[id]);
	const pct = $derived(c && c.total ? c.done / c.total : 0);
	const complete = $derived(!!c && c.total > 0 && c.done >= c.total);
	let sheet = $state(false);

	async function start() {
		try {
			await downloadList({ id, kind, title, subtitle, thumbnail });
			toast.success(yt.prefs.wifiOnly ? 'Downloading on Wi-Fi.' : 'Downloading.');
		} catch {
			toast.error('Couldn’t read the songs. Check your connection.');
		}
	}
</script>

{#if caption}
	{#if c && c.total}
		<p class="flex items-center justify-center gap-1.5 text-[13px] font-medium text-muted-foreground tabular-nums">
			<span class="flex size-4 items-center justify-center rounded-full bg-primary text-primary-foreground"><HugeiconsIcon icon={Download04Icon} class="size-3" /></span>
			{complete ? `Downloaded · ${c.total.toLocaleString()} songs` : `${yt.waiting === 'wifi' ? 'Waiting for Wi-Fi' : 'Downloading'} · ${c.done.toLocaleString()} of ${c.total.toLocaleString()}`}{c.failed ? ` · ${c.failed} couldn’t download` : ''}
		</p>
	{/if}
{:else}
<button
	type="button"
	class="flex h-10 shrink-0 items-center gap-1.5 rounded-full px-2 text-[13px] font-semibold tabular-nums {c ? 'text-primary' : 'text-muted-foreground'} active:bg-foreground/10"
	aria-label={c ? (complete ? 'Downloaded' : `Downloading, ${c.done} of ${c.total}`) : 'Download'}
	disabled={busy}
	onclick={() => (c ? (sheet = true) : start())}
>
	{#if busy}
		<svg viewBox="0 0 24 24" class="size-6 animate-spin"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-opacity=".2" stroke-width="2.5" /><path d="M12 3a9 9 0 0 1 9 9" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" /></svg>
	{:else if c && !complete}
		<svg viewBox="0 0 24 24" class="size-6 -rotate-90"><circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-opacity=".2" stroke-width="2.5" /><circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="59.7" stroke-dashoffset={59.7 * (1 - pct)} /></svg>
		<span>{c.done.toLocaleString()} of {c.total.toLocaleString()}</span>
	{:else if complete}
		<span class="flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground"><HugeiconsIcon icon={Download04Icon} class="size-4" /></span>
	{:else}
		<HugeiconsIcon icon={Download04Icon} class="size-6" />
	{/if}
</button>

{/if}

{#if sheet && c}
	<div {@attach portal}>
		<button type="button" aria-label="Close" class="fixed inset-0 z-[80] bg-black/50" transition:fade={{ duration: 180 }} onclick={() => (sheet = false)}></button>
		<div class="fixed inset-x-2 z-[81] rounded-[22px] bg-popover p-2 shadow-2xl" style="bottom:calc(var(--safe-bottom) + 8px)" transition:fly={{ y: 40, duration: 240 }}>
			<div class="px-4 pt-3 pb-2">
				<p class="truncate text-[17px] font-semibold">{c.title || title}</p>
				<p class="text-[14px] text-muted-foreground tabular-nums">{c.done.toLocaleString()} of {c.total.toLocaleString()} songs downloaded{c.failed ? ` · ${c.failed} couldn’t download` : ''}</p>
			</div>
			<button type="button" class="flex w-full rounded-xl px-4 py-3 text-left text-[16px] font-medium active:bg-foreground/[0.07]" onclick={() => ((sheet = false), start())}>Check for new songs</button>
			{#if c.failed}
				<button type="button" class="flex w-full rounded-xl px-4 py-3 text-left text-[16px] font-medium active:bg-foreground/[0.07]" onclick={() => ((sheet = false), retryFailed())}>Retry</button>
			{/if}
			<button
				type="button"
				class="flex w-full flex-col items-start rounded-xl px-4 py-3 text-left active:bg-foreground/[0.07]"
				onclick={() =>
					removeList(c.id)
						.then(() => {
							sheet = false;
							toast.info('Download removed. Songs another list keeps stay.');
						})
						.catch(() => toast.error('That did not work.'))}
			>
				<span class="text-[16px] font-medium text-[#ff6b6b]">Remove download</span>
				<span class="text-[13px] text-muted-foreground">Frees space on this iPhone. Stays in your library.</span>
			</button>
			<button type="button" class="mt-1 h-12 w-full rounded-xl text-[16px] font-semibold text-primary active:bg-foreground/[0.07]" onclick={() => (sheet = false)}>Cancel</button>
		</div>
	</div>
{/if}
