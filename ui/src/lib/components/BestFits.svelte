<script lang="ts">
	// The top of the add-to-playlist picker: the playlists this song fits best, one tap each.
	import { slide } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Add01Icon, Tick02Icon } from '@hugeicons/core-free-icons';
	import type { SongItem } from '$lib/api';
	import { ui } from '$lib/player.svelte';
	import { reducedMotion } from '$lib/platform.svelte';
	import { addToFit, bestFits, fits, type Fit } from '$lib/fit.svelte';
	import DesignedCover from './DesignedCover.svelte';

	let { song }: { song: SongItem } = $props();

	/** null while it is being worked out: the tiles' places are held, so nothing jumps. */
	let list = $state.raw<Fit[] | null>(null);
	let added = $state<Record<string, boolean>>({});
	let busy = $state('');

	$effect(() => {
		void fits.turn;
		let alive = true;
		bestFits(song).then((l) => {
			// A tile you just used stays where it is, ticked.
			if (alive && !Object.keys(added).length) list = l;
		});
		return () => (alive = false);
	});

	async function add(f: Fit) {
		if (busy || ui.addPending || added[f.playlist.id]) return;
		busy = f.playlist.id;
		added[f.playlist.id] = true;
		if (!(await addToFit(f, song))) delete added[f.playlist.id];
		busy = '';
	}
</script>

{#if !list || list.length}
	<div out:slide={{ duration: reducedMotion() ? 0 : 220, easing: cubicOut }} aria-busy={!list}>
		<h3 class="mb-2.5 text-[17px] font-semibold tracking-[-0.015em]">Best fits</h3>
		<div class="mb-5 grid grid-cols-3 gap-3">
			{#if list}
				{#each list as f (f.playlist.id)}
					{@const on = added[f.playlist.id]}
					<button
						type="button"
						class="min-w-0 cursor-pointer text-left transition-transform active:scale-[0.97]"
						onclick={() => add(f)}
						aria-label="{on ? 'Added to' : 'Add to'} {f.playlist.title}"
					>
						<span class="relative block">
							<DesignedCover title={f.playlist.title} art={f.playlist.thumbnail} class="aspect-square w-full rounded-[12px]" />
							<span class="absolute right-1.5 bottom-1.5 grid size-[30px] place-items-center rounded-full bg-white text-black shadow-md">
								<HugeiconsIcon icon={Add01Icon} altIcon={Tick02Icon} showAlt={on} strokeWidth={2.4} class="size-4" />
							</span>
						</span>
						<span class="mt-2 block truncate text-[14px] leading-tight font-semibold">{f.playlist.title}</span>
						<span class="mt-0.5 block truncate text-[12px] leading-snug text-foreground/55">{on ? 'Added' : f.why}</span>
					</button>
				{/each}
			{:else}
				{#each [0, 1, 2] as i (i)}
					<div>
						<div class="aspect-square rounded-[12px] bg-foreground/[0.07]"></div>
						<div class="mt-2 h-[17.5px] w-4/5 rounded bg-foreground/[0.07]"></div>
						<div class="mt-0.5 h-[16.5px]"></div>
					</div>
				{/each}
			{/if}
		</div>
		<h3 class="mb-1.5 text-[17px] font-semibold tracking-[-0.015em]">All playlists</h3>
	</div>
{/if}
