<script lang="ts">
	// Drive mode: one glance, one thumb. Big artwork, big type, three large controls, like, what is
	// next, and a few favorites to start. Nothing else on screen, and no map.
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { PlayIcon, PauseIcon, NextIcon, PreviousIcon, ThumbsUpIcon, Cancel01Icon, Quran01Icon, FavouriteIcon, FavouriteFilledIcon, Mosque01Icon } from '@hugeicons/core-free-icons';
	import { playback, toggleNowPlayingRating, toast } from '$lib/player.svelte';
	import { togglePause, nextTrack, prevTrack, playIndex, playPlaylist, isLocalId } from '$lib/api';
	import { thumb } from '$lib/thumb';
	import { goBack, tick } from '$lib/components/phone/phone.svelte';
	import { data } from '$lib/fof.svelte';
	import { portal } from '$lib/components/phone/fof/portal';
	import { lastQuran, recById, playSurah, Q, loadQuran } from '$lib/fof/quran-state.svelte';
	import { FALLBACK_RECITER } from '$lib/fof/quran';
	import { continuing, playSpoken } from '$lib/fof/spoken.svelte';

	const now = $derived(playback.now);
	const q = $derived(playback.queue);
	const upNext = $derived(q.items.slice(q.currentIndex + 1, q.currentIndex + 3));
	const likeable = $derived(!!now && !isLocalId(now.videoId));

	const liked = $derived(playback.rating === 'like');
	const lastLecture = $derived(continuing(['lecture', 'podcast'])[0]);
	const quran = $derived(lastQuran());

	function press(fn: () => unknown) {
		tick(10);
		void Promise.resolve(fn()).catch(() => toast.error('That did not work. Try again.'));
	}
	async function favorites() {
		const rows = data.songs.filter((s) => s.liked);
		if (!rows.length) return toast.info('Like songs in your FOF library to see them here.');
		await playPlaylist(rows, 0, undefined, 'Liked · FOF', true);
	}
	async function resumeQuran() {
		if (!Q.list) await loadQuran();
		const l = quran;
		if (!l) return;
		const r = recById(l.reciter) ?? FALLBACK_RECITER;
		await playSurah(r, l.surah, l.verse || 1, l.verse ? undefined : l.t);
	}
</script>

<div {@attach portal} data-phone-drive class="fixed inset-0 z-[70] flex flex-col bg-black text-white" style="padding:calc(var(--safe-top) + 8px) calc(var(--safe-right) + 20px) calc(var(--safe-bottom) + 14px) calc(var(--safe-left) + 20px)">
	{#if now?.thumbnail}
		<img src={thumb(now.thumbnail, 120)} alt="" class="pointer-events-none absolute inset-0 h-full w-full scale-125 object-cover opacity-35 blur-3xl" />
		<div class="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/30 via-black/55 to-black"></div>
	{/if}
	<div class="relative flex h-12 items-center justify-between">
		<span class="text-[13px] font-bold tracking-[0.18em] text-white/60 uppercase">Drive</span>
		<button type="button" aria-label="Close Drive mode" class="-mr-2 flex size-12 items-center justify-center rounded-full bg-white/10 active:bg-white/20" onclick={goBack}>
			<HugeiconsIcon icon={Cancel01Icon} class="size-6" />
		</button>
	</div>

	<div class="relative flex min-h-0 flex-1 flex-col justify-center">
		<div class="flex items-center gap-5">
			{#if now?.thumbnail}
				<img src={thumb(now.thumbnail, 400)} alt="" class="aspect-square w-[38%] shrink-0 rounded-2xl object-cover shadow-2xl" />
			{/if}
			<div class="min-w-0 flex-1">
				<p class="line-clamp-2 font-heading text-[30px] leading-[1.1] font-bold tracking-tight">{now?.title ?? 'Nothing playing'}</p>
				<p class="mt-2 truncate text-[20px] text-white/65">{now?.artists ?? 'Pick a favorite below'}</p>
			</div>
		</div>
		<div class="mt-6 h-1.5 overflow-hidden rounded-full bg-white/15">
			<div class="h-full rounded-full bg-primary" style="width:{playback.duration ? (playback.position / playback.duration) * 100 : 0}%"></div>
		</div>

		<div class="mt-8 flex items-center justify-between">
			<button type="button" aria-label="Previous" class="flex size-[84px] items-center justify-center rounded-full bg-white/10 active:bg-white/25" onclick={() => press(prevTrack)}>
				<HugeiconsIcon icon={PreviousIcon} class="size-10 fill-current" />
			</button>
			<button type="button" aria-label={playback.paused ? 'Play' : 'Pause'} class="flex size-[112px] items-center justify-center rounded-full bg-white text-black active:scale-95" onclick={() => press(togglePause)}>
				<HugeiconsIcon icon={playback.paused ? PlayIcon : PauseIcon} class="size-12 fill-current {playback.paused ? 'translate-x-0.5' : ''}" />
			</button>
			<button type="button" aria-label="Next" class="flex size-[84px] items-center justify-center rounded-full bg-white/10 active:bg-white/25" onclick={() => press(nextTrack)}>
				<HugeiconsIcon icon={NextIcon} class="size-10 fill-current" />
			</button>
		</div>
		{#if likeable}<button
			type="button"
			class="mt-5 flex h-14 items-center justify-center gap-2.5 rounded-2xl text-[18px] font-semibold active:opacity-80 disabled:opacity-30 {liked ? 'bg-primary text-primary-foreground' : 'bg-white/10'}"
			onclick={() => press(() => toggleNowPlayingRating('like'))}
		>
			<HugeiconsIcon icon={ThumbsUpIcon} class="size-6" />{liked ? 'Liked' : 'Like'}
		</button>{/if}
	</div>

	<div class="relative">
		{#if upNext.length}
			<p class="mb-1.5 text-[13px] font-bold tracking-[0.16em] text-white/50 uppercase">Up next</p>
			{#each upNext as s, i (s.video_id + i)}
				<button type="button" class="flex h-14 w-full items-center gap-3 rounded-xl text-left active:bg-white/10" onclick={() => press(() => playIndex(q.currentIndex + 1 + i))}>
					{#if s.thumbnail}<img src={thumb(s.thumbnail, 96)} alt="" class="size-11 rounded-lg object-cover" />{/if}
					<span class="min-w-0 flex-1">
						<span class="block truncate text-[17px] font-medium">{s.title}</span>
						<span class="block truncate text-[14px] text-white/55">{s.artists}</span>
					</span>
				</button>
			{/each}
		{/if}
		<p class="mt-3 mb-2 text-[13px] font-bold tracking-[0.16em] text-white/50 uppercase">Favorites</p>
		<div class="grid grid-cols-3 gap-2.5">
			<button type="button" class="flex h-[68px] flex-col items-center justify-center gap-1 rounded-2xl bg-white/10 text-[14px] font-semibold active:bg-white/20" onclick={() => press(favorites)}>
				<HugeiconsIcon icon={FavouriteFilledIcon} class="size-6 text-primary" />Liked
			</button>
			<button type="button" disabled={!quran} class="flex h-[68px] flex-col items-center justify-center gap-1 rounded-2xl bg-white/10 text-[14px] font-semibold active:bg-white/20 disabled:opacity-35" onclick={() => press(resumeQuran)}>
				<HugeiconsIcon icon={Quran01Icon} class="size-6 text-primary" />Quran
			</button>
			<button
				type="button"
				disabled={!lastLecture?.url}
				class="flex h-[68px] flex-col items-center justify-center gap-1 rounded-2xl bg-white/10 text-[14px] font-semibold active:bg-white/20 disabled:opacity-35"
				onclick={() => lastLecture?.url && press(() => playSpoken([{ url: lastLecture.url!, title: lastLecture.title, artist: lastLecture.artist, art: lastLecture.art, album: lastLecture.album, duration: lastLecture.d, kind: lastLecture.kind, ref: lastLecture.ref }], 0, lastLecture.kind, lastLecture.album || 'Listening'))}
			>
				<HugeiconsIcon icon={Mosque01Icon} class="size-6 text-primary" />Continue
			</button>
		</div>
	</div>
</div>
