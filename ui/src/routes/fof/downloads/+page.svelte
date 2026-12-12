<script lang="ts">
	// Downloads and storage for your own FOF songs (YouTube streams are never downloaded). What is on
	// this iPhone, what is downloading, the two settings, the previous app's copies (adopted, never
	// deleted), songs imported from Files, and the three ways to remove a song, kept apart.
	import { onMount } from 'svelte';
	import { fade, fly } from 'svelte/transition';
	import { open as pickFiles } from '@tauri-apps/plugin-dialog';
	import { invoke } from '@tauri-apps/api/core';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Download04Icon, CheckmarkCircle02Icon, HardDriveIcon, FileImportIcon, Settings01Icon, Search01Icon, MoreHorizontalIcon, RefreshIcon } from '@hugeicons/core-free-icons';
	import { playback, toast } from '$lib/player.svelte';
	import { playPlaylist, addLocalFolder, getLocalLibrary, type SongItem } from '$lib/api';
	import { library as lib, data, removeFromLibrary, deleteUpload } from '$lib/fof.svelte';
	import type { CloudTrack } from '$lib/fof-library';
	import FofPage from '$lib/components/phone/fof/FofPage.svelte';
	import Section from '$lib/components/phone/fof/Section.svelte';
	import Group from '$lib/components/phone/fof/Group.svelte';
	import Toggle from '$lib/components/phone/fof/Toggle.svelte';
	import Row from '$lib/components/phone/fof/Row.svelte';
	import { offline, offlinePrefs, setOfflinePrefs, startOffline, refreshOffline, download, retry, removeDownload, isOffline, offlineItem, fmtBytes } from '$lib/fof/offline.svelte';
	import { localList, save } from '$lib/fof/kv';
	import { portal } from '$lib/components/phone/fof/portal';

	onMount(() => {
		startOffline();
		void refreshOffline();
		void loadImported();
	});

	let q = $state('');
	let limit = $state(60);
	let sheet = $state<CloudTrack | null>(null);
	let confirmDelete = $state(false);
	let busy = $state(false);

	const own = $derived(offline.items.filter((i) => !i.legacy && i.owner === lib.owner));
	const legacy = $derived(offline.items.filter((i) => i.legacy));
	const ownBytes = $derived(own.reduce((a, i) => a + i.bytes, 0));
	const byKey = $derived(new Map(data.songs.map((s) => [s.key, s])));
	const onDevice = $derived(data.songs.filter((s) => isOffline(s.key)));
	const working = $derived([offline.active, ...offline.queue].filter(Boolean).map((k) => byKey.get(k) ?? ({ key: k, title: k, artists: '' } as CloudTrack)));
	const failed = $derived(Object.keys(offline.failed));
	const rest = $derived.by(() => {
		const s = q.trim().toLowerCase();
		return data.songs.filter((t) => t.category === 'Music' && (!s || `${t.title} ${t.artists}`.toLowerCase().includes(s)));
	});
	const pct = (k: string) => {
		const p = offline.progress[k];
		return p && p.total ? p.done / p.total : 0;
	};

	function playOffline(i: number) {
		if (onDevice.length) void playPlaylist(onDevice, i, undefined, 'On this iPhone').catch(() => toast.error('Playback could not start.'));
	}

	// --- Files app import -------------------------------------------------------------------
	const IMPORT_DIR = 'fof.import.dir';
	let imported = $state<SongItem[]>([]);
	async function loadImported() {
		const dir = localList<string>(IMPORT_DIR)[0];
		if (!dir) return;
		const lib = await getLocalLibrary().catch(() => null);
		imported = lib?.songs.filter((s) => s.video_id.startsWith('LOCAL:' + dir)) ?? [];
	}
	async function importFiles() {
		try {
			const picked = await pickFiles({ multiple: true, directory: false, filters: [{ name: 'Audio', extensions: ['m4a', 'mp3', 'aac', 'flac', 'wav', 'ogg', 'opus', 'aiff', 'm4b'] }] });
			const paths = (Array.isArray(picked) ? picked : picked ? [picked] : []).map(String);
			if (!paths.length) return;
			busy = true;
			const r = await invoke<{ dir: string; files: string[]; skipped: number }>('fof_import_files', { paths });
			save(IMPORT_DIR, [r.dir]);
			await addLocalFolder(r.dir);
			await loadImported();
			toast.success(`${r.files.length} added${r.skipped ? ` · ${r.skipped} skipped` : ''}`);
		} catch {
			toast.error('Those files could not be added.');
		} finally {
			busy = false;
		}
	}

	// --- the three removals -------------------------------------------------------------------
	async function act(kind: 'download' | 'library' | 'upload') {
		const t = sheet;
		if (!t) return;
		busy = true;
		try {
			if (kind === 'download') {
				await removeDownload(t.key);
				toast.info('Removed from this iPhone. Still in your library.');
			} else if (kind === 'library') {
				if (offlineItem(t.key) && !offlineItem(t.key)?.legacy) await removeDownload(t.key).catch(() => {});
				await removeFromLibrary(t.key);
				toast.info('Removed from your library. The upload is kept.');
			} else {
				if (offlineItem(t.key) && !offlineItem(t.key)?.legacy) await removeDownload(t.key).catch(() => {});
				await deleteUpload(t.key);
				toast.info('Upload deleted.');
			}
			sheet = null;
			confirmDelete = false;
		} catch {
			toast.error('That did not work. Check your connection and try again.');
		} finally {
			busy = false;
		}
	}
	function more(node: HTMLElement) {
		const io = new IntersectionObserver(([e]) => e.isIntersecting && (limit += 60), { rootMargin: '600px 0px' });
		io.observe(node);
		return () => io.disconnect();
	}
</script>

{#snippet state(t: CloudTrack)}
	{#if offline.active === t.key}
		<span class="relative flex size-10 items-center justify-center" aria-label="Downloading">
			<svg viewBox="0 0 36 36" class="size-7 -rotate-90"><circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" stroke-opacity=".15" stroke-width="3" /><circle cx="18" cy="18" r="15" fill="none" stroke="var(--primary)" stroke-width="3" stroke-linecap="round" stroke-dasharray="94.2" stroke-dashoffset={94.2 * (1 - pct(t.key))} /></svg>
		</span>
	{:else if offline.queue.includes(t.key)}
		<span class="px-2 text-[13px] text-muted-foreground">Waiting</span>
	{:else if offline.failed[t.key]}
		<button type="button" aria-label="Retry download" class="flex size-10 items-center justify-center rounded-full text-primary active:bg-primary/10" onclick={() => retry(t.key)}>
			<HugeiconsIcon icon={RefreshIcon} class="size-5" />
		</button>
	{:else if isOffline(t.key)}
		<HugeiconsIcon icon={CheckmarkCircle02Icon} class="mx-2.5 size-5 text-primary" />
	{:else}
		<button type="button" aria-label="Download" class="flex size-10 items-center justify-center rounded-full text-muted-foreground active:bg-foreground/10" onclick={() => download(t.key)}>
			<HugeiconsIcon icon={Download04Icon} class="size-5" />
		</button>
	{/if}
	<button type="button" aria-label="More" class="flex size-10 items-center justify-center rounded-full text-muted-foreground active:bg-foreground/10" onclick={() => ((sheet = t), (confirmDelete = false))}>
		<HugeiconsIcon icon={MoreHorizontalIcon} class="size-5" />
	</button>
{/snippet}

<FofPage title="Downloads" eyebrow="Your FOF songs" subtitle="Your own songs, kept on this iPhone to play without a connection. Streaming tracks are never downloaded." wash="350 45% 32%">
	<div class="mt-6 rounded-2xl bg-card/70 p-5 ring-1 ring-foreground/[0.06]">
		<div class="flex items-center gap-2 text-[13px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
			<HugeiconsIcon icon={HardDriveIcon} class="size-4 text-primary/80" />On this iPhone
		</div>
		<p class="mt-2 font-heading text-[34px] leading-none font-bold tabular-nums">{fmtBytes(ownBytes + offline.legacyBytes)}</p>
		<div class="mt-4 flex h-2 overflow-hidden rounded-full bg-foreground/10">
			<span class="h-full bg-primary" style="width:{(ownBytes / Math.max(1, ownBytes + offline.legacyBytes)) * 100}%"></span>
			<span class="h-full bg-[#d9b98a]" style="width:{(offline.legacyBytes / Math.max(1, ownBytes + offline.legacyBytes)) * 100}%"></span>
		</div>
		<div class="mt-3 space-y-1 text-[14px]">
			<span class="flex items-center gap-2"><i class="size-2 rounded-full bg-primary"></i><span class="flex-1">Downloaded here</span><span class="text-muted-foreground tabular-nums">{own.length} songs · {fmtBytes(ownBytes)}</span></span>
			{#if legacy.length}<span class="flex items-center gap-2"><i class="size-2 rounded-full bg-[#d9b98a]"></i><span class="flex-1">From the previous app</span><span class="text-muted-foreground tabular-nums">{legacy.length} songs · {fmtBytes(offline.legacyBytes)}</span></span>{/if}
		</div>
	</div>

	<Section title="Settings" icon={Settings01Icon} class="mt-8">
		<Group footer={offlinePrefs.wifiOnly ? 'Automatic downloads wait for Wi-Fi. Songs you download by hand start right away.' : 'Automatic downloads can use cellular data.'}>
			<div class="flex min-h-[56px] items-center gap-3 px-4 py-2">
				<span class="flex-1 text-[16px] font-medium">Download songs you like</span>
				<Toggle label="Download songs you like" checked={offlinePrefs.auto} onchange={(v) => setOfflinePrefs({ auto: v })} />
			</div>
			<div class="flex min-h-[56px] items-center gap-3 px-4 py-2">
				<span class="flex-1 text-[16px] font-medium">Wi-Fi only</span>
				<Toggle label="Wi-Fi only" checked={offlinePrefs.wifiOnly} onchange={(v) => setOfflinePrefs({ wifiOnly: v })} />
			</div>
		</Group>
		{#if offline.waitingForWifi}<p class="mt-2 px-4 text-[13px] text-primary">{offline.queue.length} waiting for Wi-Fi.</p>{/if}
	</Section>

	{#if working.length || failed.length}
		<Section title="Downloading" icon={Download04Icon} class="mt-8">
			<div class="-mx-2">
				{#each working as t (t.key)}
					<Row title={t.title} subtitle={offline.active === t.key ? `${Math.round(pct(t.key) * 100)}%` : 'Waiting'} progress={pct(t.key)}>
						{#snippet trailing()}{@render state(t)}{/snippet}
					</Row>
				{/each}
				{#each failed as k (k)}
					{@const t = byKey.get(k)}
					{#if t}
						<Row title={t.title} subtitle={offline.failed[k]}>
							{#snippet trailing()}{@render state(t)}{/snippet}
						</Row>
					{/if}
				{/each}
			</div>
		</Section>
	{/if}

	<Section title="On this iPhone" icon={CheckmarkCircle02Icon} class="mt-8" sub={onDevice.length ? `${onDevice.length} songs play without a connection` : ''}>
		<div class="-mx-2">
			{#each onDevice as t, i (t.key)}
				{@const item = offlineItem(t.key)}
				<Row title={t.title} subtitle="{t.artists}{item ? ' · ' + fmtBytes(item.bytes) : ''}{item?.legacy ? ' · previous app' : ''}" active={playback.now?.videoId === t.video_id} onclick={() => playOffline(i)}>
					{#snippet trailing()}{@render state(t)}{/snippet}
				</Row>
			{:else}
				<p class="px-2 text-[15px] text-muted-foreground">{lib.owner ? 'Nothing downloaded yet. Tap the arrow beside a song below.' : 'Sign in to your FOF library to download your songs.'}</p>
			{/each}
		</div>
	</Section>

	{#if legacy.length}
		<p class="mt-4 px-1 text-[13px] leading-snug text-muted-foreground">
			{legacy.length} songs were saved by the previous FOF app. They play from where it left them and are never deleted from here.
			{#if legacy.some((l) => !byKey.has(l.track))}{legacy.filter((l) => !byKey.has(l.track)).length} of them are not in your library anymore.{/if}
		</p>
	{/if}

	<Section title="From Files" icon={FileImportIcon} class="mt-8" sub="Copied into FOF Music and played like any song on this iPhone.">
		<button type="button" disabled={busy} class="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-foreground/[0.08] text-[15px] font-semibold active:opacity-70 disabled:opacity-50" onclick={importFiles}>
			<HugeiconsIcon icon={FileImportIcon} class="size-5" />Add from Files
		</button>
		{#if imported.length}
			<div class="-mx-2 mt-3">
				{#each imported as s, i (s.video_id)}
					<Row title={s.title} subtitle="{s.artists} · On this iPhone" art={s.thumbnail} active={playback.now?.videoId === s.video_id} onclick={() => playPlaylist(imported, i, undefined, 'From Files')} />
				{/each}
			</div>
		{/if}
	</Section>

	{#if lib.owner && data.songs.length}
		<Section title="Your library" icon={Download04Icon} class="mt-8">
			<label class="flex h-11 items-center gap-2 rounded-xl bg-foreground/[0.07] px-3">
				<HugeiconsIcon icon={Search01Icon} class="size-[18px] text-muted-foreground" />
				<input bind:value={q} type="search" placeholder="Find a song to download" class="h-full min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-muted-foreground" />
			</label>
			<div class="-mx-2 mt-2">
				{#each rest.slice(0, limit) as t (t.key)}
					<Row title={t.title} subtitle={t.artists}>
						{#snippet trailing()}{@render state(t)}{/snippet}
					</Row>
				{/each}
				{#if rest.length > limit}<div {@attach more}></div>{/if}
			</div>
		</Section>
	{/if}
</FofPage>

{#if sheet}
	{@const t = sheet}
	{@const item = offlineItem(t.key)}
	<div {@attach portal}>
	<button type="button" aria-label="Close" class="fixed inset-0 z-[80] bg-black/50" transition:fade={{ duration: 180 }} onclick={() => (sheet = null)}></button>
	<div class="fixed inset-x-2 z-[81] rounded-[22px] bg-popover p-2 shadow-2xl" style="bottom:calc(var(--safe-bottom) + 8px)" transition:fly={{ y: 40, duration: 240 }}>
		<div class="px-4 pt-3 pb-2">
			<p class="truncate text-[17px] font-semibold">{t.title}</p>
			<p class="truncate text-[14px] text-muted-foreground">{t.artists}</p>
		</div>
		{#if !confirmDelete}
			<button type="button" disabled={busy || !item || item.legacy} class="flex w-full flex-col items-start rounded-xl px-4 py-3 text-left active:bg-foreground/[0.07] disabled:opacity-40" onclick={() => act('download')}>
				<span class="text-[16px] font-medium">Remove download</span>
				<span class="text-[13px] text-muted-foreground">{item?.legacy ? 'Saved by the previous app; kept as it is' : item ? 'Frees space on this iPhone. Stays in your library.' : 'Not downloaded'}</span>
			</button>
			<button type="button" disabled={busy} class="flex w-full flex-col items-start rounded-xl px-4 py-3 text-left active:bg-foreground/[0.07]" onclick={() => act('library')}>
				<span class="text-[16px] font-medium">Remove from library</span>
				<span class="text-[13px] text-muted-foreground">Hides it on every device. The uploaded file is kept.</span>
			</button>
			<button type="button" disabled={busy} class="flex w-full flex-col items-start rounded-xl px-4 py-3 text-left active:bg-foreground/[0.07]" onclick={() => (confirmDelete = true)}>
				<span class="text-[16px] font-medium text-[#ff6b6b]">Delete upload…</span>
				<span class="text-[13px] text-muted-foreground">Removes the song and its file from your cloud storage.</span>
			</button>
		{:else}
			<div class="px-4 py-3">
				<p class="text-[15px] leading-snug">Delete “{t.title}” from your cloud storage? It will be gone from every device, and this can’t be undone.</p>
				<div class="mt-4 flex gap-2">
					<button type="button" class="h-11 flex-1 rounded-full bg-foreground/[0.08] text-[15px] font-semibold" onclick={() => (confirmDelete = false)}>Keep it</button>
					<button type="button" disabled={busy} class="h-11 flex-1 rounded-full bg-[#d33] text-[15px] font-semibold text-white disabled:opacity-50" onclick={() => act('upload')}>Delete upload</button>
				</div>
			</div>
		{/if}
		<button type="button" class="mt-1 h-12 w-full rounded-xl text-[16px] font-semibold text-primary active:bg-foreground/[0.07]" onclick={() => (sheet = null)}>Cancel</button>
	</div>
	</div>
{/if}
