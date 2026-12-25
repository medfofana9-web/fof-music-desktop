<script lang="ts">
	// The way into Playlist Tune-Up, under a playlist's Play and Shuffle. It is always there, at one
	// size, so the songs under it never move; the look-over runs quietly behind it.
	import type { SongItem } from '$lib/api';
	import { platform } from '$lib/platform.svelte';
	import { counts, lookOver, setCount } from '$lib/tune.svelte';

	let { id, title, songs, subtitle }: { id: string; title: string; subtitle: string; /** The whole playlist, or null while pages are missing. */ songs: () => SongItem[] | null } = $props();

	const DAYS = 3 * 864e5;
	const known = $derived(counts.of[id]);
	const n = $derived(known?.n ?? 0);

	$effect(() => {
		const list = songs();
		const pid = id;
		const sub = subtitle;
		if (!list) return;
		const c = counts.of[pid];
		if (c && c.sub === sub && Date.now() - c.at < DAYS) return;
		let alive = true;
		// Once the page has settled, and only if you stay on it.
		const timer = setTimeout(async () => {
			const found = await lookOver(pid, list).catch(() => null);
			if (alive && found) setCount(pid, sub, found.length);
		}, 2500);
		return () => ((alive = false), clearTimeout(timer));
	});
</script>

<div class={platform.isPhone ? 'px-5 pt-1 pb-3' : 'px-6 pb-4'}>
	<a
		href="/tuneup/{encodeURIComponent(id)}?title={encodeURIComponent(title)}"
		class="press flex items-center gap-3 rounded-[18px] bg-foreground/[0.07] py-3 pr-3 pl-4 transition-colors hover:bg-foreground/[0.1] {platform.isPhone ? '' : 'max-w-[460px]'}"
	>
		<span class="min-w-0 flex-1">
			<span class="block text-[16px] leading-tight font-semibold tracking-[-0.01em]">Tune up</span>
			<span class="mt-1 block truncate text-[14px] leading-tight text-foreground/60">{n ? `${n} ${n === 1 ? 'song' : 'songs'} to look at, and new ones to add` : 'New songs picked for it'}</span>
		</span>
		<span class="rounded-full bg-foreground px-3.5 py-2 text-[14px] leading-none font-semibold text-background">{n ? 'Review' : 'Open'}</span>
	</a>
</div>
