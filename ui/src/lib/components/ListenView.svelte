<script lang="ts">
	// Listen, drawn for each app: a full-screen sheet on the iPhone (pulsing rings, then the answer
	// over the cover's own colours), an inline card on the Mac's Search page. Same states, same
	// actions, one store (listen.svelte.ts).
	import { fade, fly } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { PlayIcon, FavouriteIcon, FavouriteFilledIcon, Radio01Icon, Cancel01Icon, AudioWave01Icon } from '@hugeicons/core-free-icons';
	import { platform, reducedMotion } from '$lib/platform.svelte';
	import { cancelListening, closeListen, likeFind, listen, playFind, radioFind, startListening } from '$lib/listen.svelte';

	const cover = $derived(listen.found?.cover ?? listen.found?.song?.thumbnail);
	const ms = $derived(reducedMotion() ? 0 : 320);
</script>

{#snippet rings(size: number)}
	<div class="relative flex items-center justify-center" style="width:{size * 2.8}px;height:{size * 2.8}px">
		{#each [0, 0.8, 1.6] as d (d)}
			<span class="listen-ring" style="width:{size}px;height:{size}px;animation-delay:{d}s"></span>
		{/each}
		<span class="relative flex items-center justify-center rounded-full bg-foreground text-background" style="width:{size}px;height:{size}px">
			<HugeiconsIcon icon={AudioWave01Icon} strokeWidth={2} style="width:{size * 0.44}px;height:{size * 0.44}px" />
		</span>
	</div>
{/snippet}

{#snippet answer(compact: boolean)}
	{@const f = listen.found!}
	{@const btn = 'flex items-center justify-center gap-2 rounded-xl font-semibold transition-[transform,opacity,background-color] duration-150 active:scale-[0.97]'}
	{#if compact}
		<div class="flex items-center gap-4">
			<div class="size-[72px] shrink-0 overflow-hidden rounded-lg bg-muted shadow-[0_8px_22px_-14px_rgb(0_0_0/0.7)]">
				{#if cover}<img src={cover} alt="" class="h-full w-full object-cover" />{/if}
			</div>
			<div class="min-w-0 flex-1">
				<p class="text-[12px] text-muted-foreground">Found it</p>
				<p class="truncate text-[16px] font-semibold tracking-[-0.01em]">{f.title}</p>
				<p class="truncate text-[13px] text-muted-foreground">{f.artist}{f.album ? ` · ${f.album}` : ''}</p>
			</div>
			<div class="flex shrink-0 items-center gap-2">
				<button type="button" class="{btn} size-9 rounded-full bg-foreground text-background hover:opacity-90" onclick={() => playFind(f)} aria-label="Play" title="Play">
					<HugeiconsIcon icon={PlayIcon} class="size-4 fill-current" />
				</button>
				<button type="button" class="{btn} size-9 rounded-full bg-foreground/10 hover:bg-foreground/15" onclick={() => likeFind(f)} aria-label="Like" title="Like">
					<HugeiconsIcon icon={FavouriteFilledIcon} class="size-4" />
				</button>
				<button type="button" class="{btn} size-9 rounded-full bg-foreground/10 hover:bg-foreground/15" onclick={() => radioFind(f)} aria-label="Start artist radio" title="Start artist radio">
					<HugeiconsIcon icon={Radio01Icon} class="size-4" />
				</button>
				<button type="button" class="{btn} size-9 rounded-full text-muted-foreground hover:bg-foreground/10" onclick={closeListen} aria-label="Close" title="Close">
					<HugeiconsIcon icon={Cancel01Icon} class="size-4" />
				</button>
			</div>
		</div>
	{:else}
		<p class="mb-3 text-center text-[13px] text-white/60">Found it</p>
		<div class="mx-auto aspect-square w-[64%] overflow-hidden rounded-[14px] bg-white/10 shadow-[0_18px_50px_-20px_rgb(0_0_0/0.7)]">
			{#if cover}<img src={cover} alt="" class="h-full w-full object-cover" />{/if}
		</div>
		<div class="mt-5 text-center">
			<p class="line-clamp-2 text-[22px] leading-tight font-bold tracking-[-0.02em]">{f.title}</p>
			<p class="mt-1 truncate text-[16px] text-white/60">{f.artist}{f.album ? ` · ${f.album}` : ''}</p>
		</div>
		<div class="mt-6 grid grid-cols-2 gap-2.5">
			<button type="button" class="{btn} h-12 bg-white text-[16px] text-black" onclick={() => playFind(f)}>
				<HugeiconsIcon icon={PlayIcon} class="size-[18px] fill-current" />Play
			</button>
			<button type="button" class="{btn} h-12 bg-white/15 text-[16px] text-white" onclick={() => likeFind(f)}>
				<HugeiconsIcon icon={FavouriteFilledIcon} strokeWidth={2} class="size-[18px]" />Like
			</button>
		</div>
		<button type="button" class="{btn} mt-2.5 h-12 w-full bg-white/15 text-[16px] text-white" onclick={() => radioFind(f)}>
			<HugeiconsIcon icon={Radio01Icon} strokeWidth={2} class="size-[18px]" />Start artist radio
		</button>
		<button type="button" class="mx-auto mt-4 block text-[15px] text-white/60 active:opacity-50" onclick={startListening}>Listen again</button>
	{/if}
{/snippet}

{#if platform.isPhone}
	{#if listen.phase !== 'idle'}
		<div
			class="dark absolute inset-0 z-[60] overflow-hidden bg-black text-white"
			role="dialog"
			aria-modal="true"
			aria-label="Listen"
			transition:fly={{ y: '100%', duration: ms, easing: cubicOut, opacity: 1 }}
		>
			{#if listen.phase === 'found' && cover}
				{#key cover}
					<div class="pointer-events-none absolute inset-0" transition:fade={{ duration: 600 }}>
						<img src={cover} alt="" class="listen-drift absolute top-1/2 left-1/2 h-[160%] w-[160%] max-w-none object-cover" style="filter:blur(70px) saturate(1.6)" />
						<div class="absolute inset-0 bg-black/40"></div>
					</div>
				{/key}
			{/if}
			<div class="relative flex h-full flex-col" style="padding-top:var(--safe-top);padding-bottom:max(16px, var(--safe-bottom))">
				<div class="flex h-12 shrink-0 items-center px-5">
					<button type="button" class="text-[17px] text-white/75 active:opacity-50" onclick={closeListen}>
						{listen.phase === 'listening' ? 'Cancel' : 'Done'}
					</button>
				</div>
				<div class="flex min-h-0 flex-1 flex-col justify-center px-7">
					{#if listen.phase === 'listening'}
						<div class="flex flex-col items-center" in:fade={{ duration: 200 }}>
							{@render rings(96)}
							<p class="mt-2 text-[24px] font-bold tracking-[-0.02em]">Listening</p>
							<p class="mt-2 text-[15px] text-white/55">Hold your phone near the music</p>
						</div>
					{:else if listen.phase === 'found' && listen.found}
						<div in:fade={{ duration: 260 }}>{@render answer(false)}</div>
					{:else}
						<div class="flex flex-col items-center text-center" in:fade={{ duration: 200 }}>
							<p class="text-[22px] font-bold tracking-[-0.02em]">{listen.phase === 'none' ? "Couldn't name that one" : 'Listen stopped'}</p>
							<p class="mt-2 max-w-[300px] text-[15px] text-white/60">
								{listen.phase === 'none' ? 'Try again a little closer to the music, or when the song is louder.' : listen.error}
							</p>
							<button type="button" class="mt-7 h-12 rounded-xl bg-white px-8 text-[16px] font-semibold text-black active:scale-[0.97]" onclick={startListening}>Try again</button>
						</div>
					{/if}
				</div>
			</div>
		</div>
	{/if}
{:else if listen.phase !== 'idle'}
	<div class="mb-8 max-w-2xl rounded-2xl bg-foreground/[0.06] p-4" transition:fly={{ y: -8, duration: ms, easing: cubicOut }}>
		{#if listen.phase === 'listening'}
			<div class="flex items-center gap-2">
				<div class="-my-6 -ml-4 scale-[0.55]">{@render rings(56)}</div>
				<div class="-ml-6 min-w-0 flex-1">
					<p class="text-[16px] font-semibold tracking-[-0.01em]">Listening</p>
					<p class="text-[13px] text-muted-foreground">Play the song near your Mac's microphone</p>
				</div>
				<button type="button" class="rounded-lg px-3 py-1.5 text-[13px] text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground" onclick={cancelListening}>Cancel</button>
			</div>
		{:else if listen.phase === 'found' && listen.found}
			{@render answer(true)}
		{:else}
			<div class="flex items-center gap-4">
				<div class="min-w-0 flex-1">
					<p class="text-[16px] font-semibold">{listen.phase === 'none' ? "Couldn't name that one" : 'Listen stopped'}</p>
					<p class="text-[13px] text-muted-foreground">
						{listen.phase === 'none' ? 'Try again a little closer to the music, or when the song is louder.' : listen.error}
					</p>
				</div>
				<button type="button" class="rounded-lg bg-foreground px-4 py-2 text-[13px] font-semibold text-background hover:opacity-90" onclick={startListening}>Try again</button>
				<button type="button" class="rounded-lg px-3 py-2 text-[13px] text-muted-foreground hover:bg-foreground/10" onclick={closeListen}>Close</button>
			</div>
		{/if}
	</div>
{/if}

<style>
	.listen-ring {
		position: absolute;
		border-radius: 999px;
		border: 1.5px solid color-mix(in oklab, var(--foreground) 40%, transparent);
		animation: listen-pulse 2.4s cubic-bezier(0.2, 0, 0, 1) infinite;
	}
	@keyframes listen-pulse {
		from { transform: scale(1); opacity: 0.9; }
		to { transform: scale(2.7); opacity: 0; }
	}
	.listen-drift {
		transform: translate(-50%, -50%);
		animation: listen-drift 38s ease-in-out infinite alternate;
	}
	@keyframes listen-drift {
		to { transform: translate(-53%, -47%) rotate(-10deg) scale(1.08); }
	}
	@media (prefers-reduced-motion: reduce) {
		.listen-ring, .listen-drift { animation: none; }
	}
</style>
