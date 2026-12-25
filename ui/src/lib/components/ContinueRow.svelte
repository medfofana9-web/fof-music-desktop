<script lang="ts">
	// "Playing on your Mac · Continue": the song the other linked device is on, carried on here from
	// the same second (src-tauri/src/state.rs, link_continue_here). Nothing while no device has one.
	import { slide } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { linkContinueHere } from '$lib/api';
	import { kindOf, link } from '$lib/link.svelte';
	import { toast } from '$lib/player.svelte';
	import { reducedMotion } from '$lib/platform.svelte';
	import { thumb } from '$lib/thumb';

	let { class: cls = '' }: { class?: string } = $props();

	const track = $derived(link.canContinue && link.player ? link.track : null);
	let starting = $state('');
	const busy = $derived(!!track && starting === track.id);

	async function go() {
		if (!track || busy) return;
		starting = track.id;
		try {
			await linkContinueHere();
		} catch {
			toast.error("This can't be played right now.");
		} finally {
			starting = '';
		}
	}
</script>

{#if track}
	<div transition:slide={{ duration: reducedMotion() ? 0 : 260, easing: cubicOut }}>
		<div class={cls}>
			<button type="button" class="press row flex w-full cursor-pointer items-center gap-3 rounded-[16px] p-2 pr-3 text-left" onclick={go}>
				{#if track.thumbnail}
					<img src={thumb(track.thumbnail, 120)} alt="" class="size-[48px] shrink-0 rounded-[10px] object-cover" />
				{:else}
					<span class="size-[48px] shrink-0 rounded-[10px] bg-foreground/10"></span>
				{/if}
				<span class="min-w-0 flex-1">
					<span class="block text-[12.5px] font-medium text-foreground/55">{link.isPlaying ? 'Playing' : 'Paused'} on your {kindOf(link.player?.name)}</span>
					<span class="block truncate text-[15.5px] font-semibold tracking-[-0.01em]">{track.title}{track.artist ? ` · ${track.artist}` : ''}</span>
				</span>
				<span class="shrink-0 rounded-full bg-foreground px-3.5 py-[7px] text-[13.5px] font-semibold text-background transition-opacity {busy ? 'opacity-60' : ''}">{busy ? 'Starting' : 'Continue'}</span>
			</button>
		</div>
	</div>
{/if}

<style>
	.row {
		background: color-mix(in oklab, var(--foreground) 8%, transparent);
		box-shadow: inset 0 0 0 0.5px color-mix(in oklab, var(--foreground) 10%, transparent);
	}
</style>
