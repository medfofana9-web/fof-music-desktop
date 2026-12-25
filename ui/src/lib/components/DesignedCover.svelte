<script lang="ts" module>
	import { LIBRARY_SONGS, LIKED_MUSIC_ID, ON_REPEAT_ID, isLocalPlaylist, type BrowseItem } from '$lib/api';
	import { ownedByUser } from '$lib/player.svelte';

	export type Mark = 'heart' | 'repeat' | undefined;
	export const isLikedList = (id: string) => id === LIKED_MUSIC_ID || id === 'LM' || id === 'VLLM';
	export const markOf = (id: string): Mark => (isLikedList(id) ? 'heart' : id === ON_REPEAT_ID ? 'repeat' : undefined);
	// A cover the user picked for the playlist themselves is a file on this device; even Liked's heart gives way to it.
	const custom = (url?: string | null) => !!url && /^(asset|file|limusic\w*|tauri|blob):|asset\.localhost|^\//.test(url);
	/** The user's own lists (and Liked and On Repeat): their pictures, on a base in their own colour. */
	export const isDesigned = (item: BrowseItem): boolean =>
		item.kind === 'playlist' && (!!markOf(item.id) || isLocalPlaylist(item.id) || ownedByUser(item));
	/** "Med Fofana • 36 tracks" → "36 songs": the count is the half worth a line. */
	export const songCount = (item: BrowseItem) => {
		const n = item.subtitle?.split(/\s*[•·]\s*/).find((p) => /\d/.test(p))?.match(/[\d.,]+/)?.[0];
		return n ? `${n} ${n === '1' ? 'song' : 'songs'}` : '';
	};
</script>

<script lang="ts">
	// The user's own playlist: its picture, whole. As a `card` the picture stands on a base in one deep
	// colour taken from it, with the name and the count on the base, so callers print neither again.
	// `art` may be several song covers (For You's mixes), set four to a cover. `wash` is the colour on
	// its own, for the top of the playlist's page. Type scales with the cover (cqw).
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { FavouriteFilledIcon, ListRestartIcon } from '@hugeicons/core-free-icons';
	import { artworkBase } from '$lib/artcolor';
	import { hexToHsv, hsvToHex } from '$lib/color';
	import { thumb } from '$lib/thumb';

	let {
		title,
		art,
		mark: wanted,
		sub = '',
		card = false,
		wash = false,
		class: cls = ''
	}: {
		title: string;
		art?: string | string[] | null;
		mark?: Mark;
		sub?: string;
		card?: boolean;
		wash?: boolean;
		class?: string;
	} = $props();

	const all = $derived((Array.isArray(art) ? art : [art]).filter((a): a is string => !!a));
	const mark = $derived(custom(all[0]) ? undefined : wanted);
	/** Per picture: 0 = the size asked for, 1 = the original address, 2 = gone. */
	let missed = $state<Record<string, number>>({});
	const pics = $derived.by(() => {
		if (mark || wash) return [];
		const ok = [...new Set(all)].filter((a) => (missed[a] ?? 0) < 2);
		return ok.length >= 4 ? ok.slice(0, 4) : ok.slice(0, 1);
	});
	const src = (a: string) => (missed[a] ? a : thumb(a, pics.length > 1 ? 300 : 600));

	let read = $state<string | null>(null);
	const first = $derived(all[0]);
	$effect(() => {
		const url = mark ? undefined : thumb(first, 120);
		read = null;
		if (!url) return;
		let alive = true;
		artworkBase(url)
			.then((hex) => alive && (read = hex))
			.catch(() => {});
		return () => (alive = false);
	});
	// Deep, never pale: white type sits on it, so the reading keeps its hue and gets a set depth.
	const deep = (hex: string) => {
		const c = hexToHsv(hex);
		return c ? hsvToHex({ h: c.h, s: Math.min(0.84, Math.max(0.6, c.s)), v: Math.min(0.72, Math.max(0.6, c.v)) }) : null;
	};
	// A list with no picture gets a hue of its own name. One whose picture has no colour in it, or
	// hasn't been read yet, stands on graphite.
	const hue = $derived([...title].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7));
	const color = $derived(mark ? '#e0263f' : ((read && deep(read)) || (first ? '#4a4b52' : `hsl(${hue} 52% 42%)`)));
</script>

<div class="designed {cls}" class:card class:wash style="--c:{color}">
	<div class="art" class:four={pics.length > 1}>
		{#if mark && !wash}
			<span class="mark"><HugeiconsIcon icon={mark === 'heart' ? FavouriteFilledIcon : ListRestartIcon} class="h-full w-full" /></span>
		{/if}
		{#each pics as a (a)}
			<img
				src={src(a)}
				alt=""
				loading="lazy"
				draggable="false"
				onerror={() => (missed[a] = missed[a] || src(a) === a ? 2 : 1)}
			/>
		{/each}
	</div>
	{#if card}
		<div class="base" class:melt={pics.length > 0}>
			<b>{mark === 'heart' ? LIBRARY_SONGS : title}</b>
			<i>{mark === 'repeat' ? 'Your most played' : sub || 'Playlist'}</i>
		</div>
	{/if}
</div>

<style>
	.designed {
		position: relative;
		container-type: inline-size;
		overflow: hidden;
		color: #fff;
		--base: color-mix(in oklab, var(--c) 66%, #120d14);
		background: var(--base);
		transition: background-color 0.25s ease;
	}
	.designed::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: inherit;
		box-shadow: inset 0 0 0 0.5px rgb(255 255 255 / 0.12);
		pointer-events: none;
	}
	.wash {
		background: radial-gradient(
			120% 110% at 18% 0%,
			color-mix(in oklab, var(--c) 82%, #120d14) 0%,
			color-mix(in oklab, var(--c) 40%, #0c090e) 100%
		);
	}
	.art {
		position: absolute;
		inset: 0;
	}
	.card .art {
		position: relative;
		width: 100cqw;
		height: 100cqw;
	}
	.four {
		display: grid;
		grid-template: 1fr 1fr / 1fr 1fr;
	}
	img {
		display: block;
		width: 100%;
		height: 100%;
		min-height: 0;
		object-fit: cover;
	}
	.mark {
		position: absolute;
		top: 31cqw;
		left: 31cqw;
		width: 38cqw;
		height: 38cqw;
		color: rgb(255 255 255 / 0.94);
	}
	.base {
		position: relative;
		padding: 4cqw 8cqw 7cqw;
	}
	/* The foot of the picture runs into the base. A gradient, not a blur: nothing to repaint. */
	.melt::before {
		content: '';
		position: absolute;
		inset: auto 0 calc(100% - 0.5px);
		height: 9cqw;
		background: linear-gradient(to top, var(--base), transparent);
	}
	b,
	i {
		position: relative;
		display: block;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	b {
		font-size: clamp(12.5px, 7.6cqw, 27px);
		font-weight: 700;
		line-height: 1.22;
		letter-spacing: -0.02em;
	}
	i {
		margin-top: 0.5cqw;
		font-size: clamp(11px, 5.6cqw, 15.5px);
		font-style: normal;
		line-height: 1.35;
		color: rgb(255 255 255 / 0.7);
	}
</style>
