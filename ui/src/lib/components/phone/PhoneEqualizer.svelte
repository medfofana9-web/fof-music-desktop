<script lang="ts">
	// Five-band equalizer for the iPhone's AVPlayer (src-tauri/ios/Sources/FofEQ.swift).
	// Presets fill the bands; dragging a band makes the curve "Custom". The phone keeps the curve.
	import { invoke } from '@tauri-apps/api/core';
	import { onMount } from 'svelte';

	const BANDS = ['60', '250', '1K', '4K', '12K'];
	const PRESETS: [string, number[]][] = [
		['Flat', [0, 0, 0, 0, 0]],
		['Bass boost', [6, 3, 0, 0, 1]],
		['Vocal', [-2, 0, 3, 3, 1]],
		['Treble', [0, 0, 0, 3, 5]],
		['Loudness', [4, 1, -1, 2, 4]],
		['Spoken word', [-4, 0, 3, 2, 0]]
	];

	let gains = $state([0, 0, 0, 0, 0]);
	let available = $state(true);
	const preset = $derived(PRESETS.find(([, g]) => g.every((v, i) => Math.abs(v - gains[i]) < 0.05))?.[0] ?? 'Custom');

	onMount(async () => {
		try {
			gains = await invoke<number[]>('fof_eq_get');
		} catch {
			available = false;
		}
	});

	let timer: ReturnType<typeof setTimeout> | undefined;
	function push() {
		clearTimeout(timer);
		timer = setTimeout(() => invoke('fof_eq_set', { gains: $state.snapshot(gains) }).catch(() => {}), 60);
	}
	function pick(g: number[]) {
		gains = [...g];
		push();
	}
</script>

{#if available}
	<div class="px-4 pt-3 pb-4">
		<div class="mb-4 flex gap-2 overflow-x-auto [scrollbar-width:none]">
			{#each PRESETS as [name, g] (name)}
				<button
					class="h-8 shrink-0 rounded-full px-3.5 text-[14px] font-medium transition-[transform,background-color] active:scale-95 {preset === name
						? 'bg-primary text-primary-foreground'
						: 'bg-foreground/[0.07] text-foreground/80'}"
					onclick={() => pick(g)}>{name}</button
				>
			{/each}
			{#if preset === 'Custom'}
				<span class="flex h-8 shrink-0 items-center rounded-full bg-primary px-3.5 text-[14px] font-medium text-primary-foreground">Custom</span>
			{/if}
		</div>
		<div class="flex items-stretch justify-between gap-2">
			{#each BANDS as label, i (label)}
				<label class="flex flex-1 flex-col items-center gap-2">
					<span class="text-[13px] tabular-nums text-foreground/70">{gains[i] > 0 ? '+' : ''}{gains[i].toFixed(0)}</span>
					<input
						type="range"
						min="-12"
						max="12"
						step="1"
						bind:value={gains[i]}
						oninput={push}
						aria-label="{label} Hz"
						class="eq h-36 w-8 accent-[var(--primary)]"
					/>
					<span class="text-[12px] font-medium text-foreground/55">{label}</span>
				</label>
			{/each}
		</div>
	</div>
{/if}

<style>
	.eq {
		writing-mode: vertical-lr;
		direction: rtl;
		appearance: slider-vertical;
	}
</style>
