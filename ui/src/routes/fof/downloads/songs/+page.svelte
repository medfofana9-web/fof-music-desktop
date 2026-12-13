<script lang="ts">
	// Downloaded songs (YouTube Music, kept by "Keep library downloaded" or a Download button): every
	// one plays with no connection. Waiting and failed songs are one tap away, with Retry.
	import { onMount } from 'svelte';
	import { fade, fly } from 'svelte/transition';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Search01Icon, MoreHorizontalIcon, RefreshIcon } from '@hugeicons/core-free-icons';
	import { playback, toast } from '$lib/player.svelte';
	import { playPlaylist, type SongItem } from '$lib/api';
	import FofPage from '$lib/components/phone/fof/FofPage.svelte';
	import Row from '$lib/components/phone/fof/Row.svelte';
	import Seg from '$lib/components/phone/fof/Seg.svelte';
	import { portal } from '$lib/components/phone/fof/portal';
	import { yt, startYtOffline, refreshYt, removeSongs, retryFailed, fmtGB, type YtTrack } from '$lib/fof/ytOffline.svelte';

	onMount(() => {
		startYtOffline();
		void refreshYt();
	});

	let tab = $state('done');
	let q = $state('');
	let limit = $state(80);
	let sheet = $state<YtTrack | null>(null);

	const counts = $derived({
		done: yt.tracks.filter((t) => t.status === 'done').length,
		queued: yt.tracks.filter((t) => t.status === 'queued').length,
		failed: yt.tracks.filter((t) => t.status === 'failed').length
	});
	const list = $derived.by(() => {
		const s = q.trim().toLowerCase();
		return yt.tracks.filter((t) => t.status === tab && (!s || `${t.title} ${t.artists} ${t.album}`.toLowerCase().includes(s)));
	});
	const asSong = (t: YtTrack): SongItem => ({ video_id: t.videoId, title: t.title || 'Song', artists: t.artists, album: t.album || undefined, duration: t.duration || undefined, thumbnail: t.art || t.thumbnail || undefined });
	const pct = (id: string) => {
		const p = yt.progress[id];
		return p && p.total ? p.done / p.total : 0;
	};
	function play(i: number) {
		if (tab !== 'done') return;
		void playPlaylist(list.map(asSong), i, undefined, 'Downloaded songs').catch(() => toast.error('Playback could not start.'));
	}
	function more(node: HTMLElement) {
		const io = new IntersectionObserver(([e]) => e.isIntersecting && (limit += 80), { rootMargin: '600px 0px' });
		io.observe(node);
		return () => io.disconnect();
	}
</script>

<FofPage title="Downloaded songs" subtitle="{counts.done.toLocaleString()} songs · {fmtGB(yt.bytes)} · Play with no connection." wash="350 45% 32%">
	<div class="mt-5">
		<Seg bind:value={tab} options={[['done', 'Downloaded'], ['queued', `Waiting${counts.queued ? ' ' + counts.queued : ''}`], ['failed', `Failed${counts.failed ? ' ' + counts.failed : ''}`]]} />
	</div>
	<label class="mt-3 flex h-11 items-center gap-2 rounded-xl bg-foreground/[0.07] px-3">
		<HugeiconsIcon icon={Search01Icon} class="size-[18px] text-muted-foreground" />
		<input bind:value={q} type="search" placeholder="Find a downloaded song" class="h-full min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-muted-foreground" />
	</label>
	{#if tab === 'failed' && counts.failed}
		<button type="button" class="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-foreground/[0.08] text-[15px] font-semibold text-primary active:opacity-70" onclick={() => retryFailed()}>
			<HugeiconsIcon icon={RefreshIcon} class="size-5" />Retry all
		</button>
	{/if}
	<div class="-mx-2 mt-2">
		{#each list.slice(0, limit) as t, i (t.videoId)}
			<Row
				title={t.title || t.videoId}
				subtitle={tab === 'failed' ? t.error || 'Couldn’t download' : tab === 'queued' ? (yt.active.includes(t.videoId) ? `${Math.round(pct(t.videoId) * 100)}%` : t.artists || 'Waiting') : `${t.artists}${t.bytes ? ' · ' + fmtGB(t.bytes) : ''}`}
				art={t.art || t.thumbnail}
				progress={yt.active.includes(t.videoId) ? Math.max(0.02, pct(t.videoId)) : 0}
				active={playback.now?.videoId === t.videoId}
				onclick={() => play(i)}
			>
				{#snippet trailing()}
					{#if t.status === 'failed'}
						<button type="button" aria-label="Retry download" class="flex size-10 items-center justify-center rounded-full text-primary active:bg-primary/10" onclick={() => retryFailed([t.videoId])}>
							<HugeiconsIcon icon={RefreshIcon} class="size-5" />
						</button>
					{/if}
					<button type="button" aria-label="More" class="flex size-10 items-center justify-center rounded-full text-muted-foreground active:bg-foreground/10" onclick={() => (sheet = t)}>
						<HugeiconsIcon icon={MoreHorizontalIcon} class="size-5" />
					</button>
				{/snippet}
			</Row>
		{:else}
			<p class="px-2 pt-6 text-center text-[15px] text-muted-foreground">
				{tab === 'done' ? (q ? 'No downloaded song matches.' : 'Nothing downloaded yet. Turn on Keep library downloaded, or tap Download on a playlist or album.') : tab === 'queued' ? 'Nothing waiting.' : 'Every song downloaded.'}
			</p>
		{/each}
		{#if list.length > limit}<div {@attach more}></div>{/if}
	</div>
</FofPage>

{#if sheet}
	{@const t = sheet}
	<div {@attach portal}>
		<button type="button" aria-label="Close" class="fixed inset-0 z-[80] bg-black/50" transition:fade={{ duration: 180 }} onclick={() => (sheet = null)}></button>
		<div class="fixed inset-x-2 z-[81] rounded-[22px] bg-popover p-2 shadow-2xl" style="bottom:calc(var(--safe-bottom) + 8px)" transition:fly={{ y: 40, duration: 240 }}>
			<div class="px-4 pt-3 pb-2">
				<p class="truncate text-[17px] font-semibold">{t.title}</p>
				<p class="truncate text-[14px] text-muted-foreground">{t.artists}</p>
			</div>
			<button
				type="button"
				class="flex w-full flex-col items-start rounded-xl px-4 py-3 text-left active:bg-foreground/[0.07]"
				onclick={() =>
					removeSongs([t.videoId])
						.then(() => {
							toast.info('Removed from this iPhone. Still in your library.');
							sheet = null;
						})
						.catch(() => toast.error('That did not work.'))}
			>
				<span class="text-[16px] font-medium text-[#ff6b6b]">{t.status === 'done' ? 'Remove download' : 'Cancel download'}</span>
				<span class="text-[13px] text-muted-foreground">Frees space on this iPhone. Stays in your library and playlists.</span>
			</button>
			<button type="button" class="mt-1 h-12 w-full rounded-xl text-[16px] font-semibold text-primary active:bg-foreground/[0.07]" onclick={() => (sheet = null)}>Cancel</button>
		</div>
	</div>
{/if}
