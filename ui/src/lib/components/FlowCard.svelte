<script lang="ts">
	// DJ Flow's switch, under Tune up. The words open the flow itself (/flow).
	import type { SongItem } from '$lib/api';
	import { Switch } from '$lib/components/ui/switch';
	import { flow, turnFlow } from '$lib/flow.svelte';
	import { platform } from '$lib/platform.svelte';
	import { toast } from '$lib/player.svelte';

	let { id, title, songs, framed = true }: { id: string; title: string; /** The whole playlist; null when a page of it can't be had. */ songs: () => Promise<SongItem[] | null>; framed?: boolean } = $props();
	const on = $derived(!!flow.on[id]);
	const busy = $derived(flow.list === id);
	let turning = false;
	async function turn(v: boolean) {
		if (turning) return;
		turning = true;
		// At once: the rest of a long playlist can take a moment.
		if (v) flow.on[id] = true;
		try {
			const all = await songs();
			if (!all) throw 'The whole playlist couldn’t be read. Try again in a moment.';
			await turnFlow(id, v, all);
		} catch (e) {
			if (v) delete flow.on[id];
			toast.error(String(e));
		} finally {
			turning = false;
		}
	}
	const sub = $derived(!on ? 'Best order, blended together' : busy ? `Listening to the songs, ${flow.done} of ${flow.of}` : flow.playing === id ? 'Playing in its best order' : 'Press Play to start');
</script>

{#snippet words()}
	<span class="block text-[16px] leading-tight font-semibold tracking-[-0.01em]">DJ Flow</span>
	<span class="mt-1 block truncate text-[14px] leading-tight text-foreground/60 tabular-nums">{sub}</span>
{/snippet}

<div class={framed ? (platform.isPhone ? 'px-5 pb-3' : 'px-6 pb-4') : ''}>
	<div class="flex items-center gap-3 rounded-[18px] bg-foreground/[0.07] pr-4 {platform.isPhone || !framed ? '' : 'max-w-[460px]'}">
		{#if framed}
			<a href="/flow/{encodeURIComponent(id)}?title={encodeURIComponent(title)}" class="press min-w-0 flex-1 py-3 pl-4">{@render words()}</a>
		{:else}
			<span class="min-w-0 flex-1 py-3 pl-4">{@render words()}</span>
		{/if}
		<Switch checked={on} onCheckedChange={turn} aria-label="DJ Flow" class="flow-switch" />
	</div>
</div>

<style>
	/* iOS's own size and green, on both apps. */
	:global([data-slot='switch'].flow-switch) {
		width: 51px;
		height: 31px;
		border: 0;
		padding: 2px;
	}
	:global([data-slot='switch'].flow-switch[data-state='checked']) {
		background: #34c759;
	}
	:global([data-slot='switch'].flow-switch > [data-slot='switch-thumb']) {
		width: 27px;
		height: 27px;
		background: #fff;
		translate: 0;
	}
	:global([data-slot='switch'].flow-switch[data-state='checked'] > [data-slot='switch-thumb']) {
		translate: 20px;
	}
</style>
