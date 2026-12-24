<script lang="ts" module>
	import { LIKED_MUSIC_ID, ON_REPEAT_ID, isLocalPlaylist, type BrowseItem } from '$lib/api';
	import { ownedByUser } from '$lib/player.svelte';

	export type Mark = 'heart' | 'repeat' | undefined;
	export const isLikedList = (id: string) => id === LIKED_MUSIC_ID || id === 'LM' || id === 'VLLM';
	export const markOf = (id: string): Mark => (isLikedList(id) ? 'heart' : id === ON_REPEAT_ID ? 'repeat' : undefined);
	// A cover the user picked for the playlist themselves is a file on this device; it always wins.
	const custom = (url?: string | null) => !!url && /^(asset|file|limusic\w*|tauri|blob):|asset\.localhost|^\//.test(url);
	/** The user's own lists (and Liked and On Repeat) wear a designed cover; everything else keeps its artwork. */
	export function isDesigned(item: BrowseItem): boolean {
		if (item.kind !== 'playlist' || custom(item.thumbnail)) return false;
		return !!markOf(item.id) || isLocalPlaylist(item.id) || ownedByUser(item);
	}
	/** "Med Fofana • 36 tracks" → "36 songs": the count is the half worth a line. */
	export const songCount = (item: BrowseItem) => {
		const n = item.subtitle?.split(/\s*[•·]\s*/).find((p) => /\d/.test(p))?.match(/[\d.,]+/)?.[0];
		return n ? `${n} ${n === '1' ? 'song' : 'songs'}` : '';
	};
</script>

<script lang="ts">
	// A cover for a list that has no artwork of its own: one deep colour taken from the songs inside it
	// (the same reading "adapt colours to artwork" uses), and its name set large. The name is on the
	// cover, so callers don't print it again underneath. Type scales with the cover (cqw).
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { FavouriteFilledIcon, ListRestartIcon } from '@hugeicons/core-free-icons';
	import { artworkAccent } from '$lib/artcolor';
	import { hexToHsv, hsvToHex } from '$lib/color';
	import { thumb } from '$lib/thumb';

	let {
		title,
		art,
		mark,
		label = true,
		class: cls = ''
	}: { title: string; art?: string | null; mark?: Mark; label?: boolean; class?: string } = $props();

	let read = $state<string | null>(null);
	$effect(() => {
		const url = mark ? undefined : thumb(art, 120);
		read = null;
		if (!url) return;
		let alive = true;
		artworkAccent(url)
			.then((hex) => alive && (read = hex))
			.catch(() => {});
		return () => (alive = false);
	});
	// Until the artwork has been read, and for artwork with no colour in it: a hue of the name's own.
	const hue = $derived([...title].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7));
	// Deep, never pale: white type sits on it, so the reading keeps its hue and gets a set depth.
	const deep = (hex: string) => {
		const c = hexToHsv(hex);
		return c && c.s > 0.12 ? hsvToHex({ h: c.h, s: Math.min(0.86, Math.max(0.62, c.s)), v: Math.min(0.72, Math.max(0.6, c.v)) }) : null;
	};
	const color = $derived(mark ? '#e0263f' : ((read && deep(read)) || `hsl(${hue} 52% 42%)`));
</script>

<div class="designed {cls}" style="--c:{color}">
	{#if mark}
		<span class="mark {label ? '' : 'alone'}">
			<HugeiconsIcon icon={mark === 'heart' ? FavouriteFilledIcon : ListRestartIcon} class="h-full w-full" />
		</span>
	{/if}
	{#if label}<span class="name">{title}</span>{/if}
</div>

<style>
	.designed {
		position: relative;
		container-type: inline-size;
		overflow: hidden;
		color: #fff;
		background: radial-gradient(
			120% 110% at 18% 0%,
			color-mix(in oklab, var(--c) 82%, #120d14) 0%,
			color-mix(in oklab, var(--c) 40%, #0c090e) 100%
		);
		box-shadow: inset 0 0 0 0.5px rgb(255 255 255 / 0.12);
	}
	.name {
		position: absolute;
		inset: auto 5cqw 7cqw 8cqw;
		display: -webkit-box;
		overflow: hidden;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		font-size: clamp(11px, 13.5cqw, 44px);
		font-weight: 700;
		line-height: 1.08;
		letter-spacing: -0.03em;
		text-align: left;
		text-wrap: balance;
	}
	.mark {
		position: absolute;
		top: 9cqw;
		left: 8cqw;
		width: 19cqw;
		height: 19cqw;
		color: rgb(255 255 255 / 0.92);
	}
	.mark.alone {
		top: 27cqw;
		left: 27cqw;
		width: 46cqw;
		height: 46cqw;
	}
</style>
