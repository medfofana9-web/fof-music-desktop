// DJ Flow: which playlists have it on, measuring their songs, and the long blend while one plays.
import { listen } from '@tauri-apps/api/event';
import * as api from './api';
import type { SongItem } from './api';
import { flowOrder, type Traits } from './flow';
import { playback, playFrom } from './player.svelte';
import type { BrowseItem } from './api';

const ON = 'fof:flow:on';
const NOW = 'fof:flow:now';
/** Songs measured of one playlist. Each is a look-up and about 600 KB. */
const MOST = 150;
const read = <T,>(k: string, none: T): T => {
	try {
		return JSON.parse(localStorage.getItem(k) ?? 'null') ?? none;
	} catch {
		return none;
	}
};
const store = (k: string, v: unknown) => {
	try {
		localStorage.setItem(k, JSON.stringify(v));
	} catch {
		/* storage full: remembered for this visit */
	}
};

export const flow = $state({
	/** This app can (it came with iPhone 21): before that the switch isn't shown. */
	ready: false,
	on: read<Record<string, true>>(ON, {}),
	traits: {} as Record<string, Traits>,
	/** The playlist being measured, and how far along. */
	list: '',
	done: 0,
	of: 0,
	/** The playlist whose flow is playing. */
	playing: read<string>(NOW, '')
});

let songsOf: { id: string; songs: SongItem[] } | null = null;

const bare = (ids: string[]) => ids.filter((id) => !api.isLocalId(id));

/** At launch: whether the app has it, and whether the queue it came back with is a flow. */
export async function startFlow() {
	try {
		await api.flowKnown([]);
	} catch {
		return;
	}
	flow.ready = true;
	void listen<{ videoId: string; traits: Traits | null }>('flow-song', ({ payload: p }) => {
		if (p.traits) flow.traits[p.videoId] = p.traits;
		if (!flow.list) return;
		flow.done = Math.min(flow.of, flow.done + 1);
		// As it learns, what comes next gets better; not after every song, or the queue never sits still.
		if (flow.done % 12 === 0) reorder();
	});
	void listen('flow-done', () => {
		reorder();
		flow.list = '';
	});
	$effect.root(() => {
		// The queue moved on to something else: normal changes between songs again.
		$effect(() => {
			const src = playback.queue.sourceId;
			if (flow.playing && src && src !== flow.playing) setPlaying('');
		});
	});
	if (flow.playing) void api.flowSet(true).catch(() => {});
}

function setPlaying(id: string) {
	flow.playing = id;
	store(NOW, id);
	void api.flowSet(!!id).catch(() => {});
}

/** Put what is still to come in the best order known now. */
function reorder() {
	const id = flow.playing;
	if (!id || songsOf?.id !== id || playback.queue.sourceId !== id) return;
	const q = playback.queue;
	const now = q.items[q.currentIndex];
	const next = q.items.slice(q.currentIndex + 1).filter((s) => !s.queued && !s.autoplay);
	if (!now || next.length < 2) return;
	const ids = flowOrder([now, ...next], flow.traits, now).slice(1).map((s) => s.video_id);
	// What you put next yourself stays first.
	const yours = q.items.slice(q.currentIndex + 1).filter((s) => s.queued).map((s) => s.video_id);
	void api.flowOrder([...yours, ...ids]).catch(() => {});
}

async function learn(id: string, songs: SongItem[]) {
	const ids = [...new Set(bare(songs.map((s) => s.video_id)))].slice(0, MOST);
	const known = await api.flowKnown(ids).catch(() => ({}) as Record<string, Traits>);
	Object.assign(flow.traits, known);
	const rest = ids.filter((v) => !known[v]);
	flow.list = rest.length ? id : '';
	flow.of = ids.length;
	flow.done = ids.length - rest.length;
	if (rest.length) await api.flowMeasure(rest).catch(() => (flow.list = ''));
	else reorder();
}

/** The switch. `songs` is the whole playlist. */
export async function turnFlow(id: string, on: boolean, songs: SongItem[]) {
	if (on) flow.on[id] = true;
	else delete flow.on[id];
	store(ON, $state.snapshot(flow.on));
	if (!on) {
		if (flow.list === id) {
			flow.list = '';
			void api.flowMeasure([]).catch(() => {});
		}
		if (flow.playing === id) setPlaying('');
		return;
	}
	songsOf = { id, songs };
	if (playback.queue.sourceId === id) {
		setPlaying(id);
		reorder();
	}
	await learn(id, songs);
}

/** Play a playlist as a flow, from `first` when a song was tapped. */
export async function playFlow(source: BrowseItem, songs: SongItem[], first: SongItem | null) {
	songsOf = { id: source.id, songs };
	const known = await Promise.race([
		api.flowKnown(bare(songs.map((s) => s.video_id))).catch(() => ({})),
		new Promise<Record<string, Traits>>((r) => setTimeout(() => r({}), 400))
	]);
	Object.assign(flow.traits, known);
	const items = flowOrder(songs, flow.traits, first);
	setPlaying(source.id);
	await playFrom(source, items, 0, source.id);
	if (flow.list !== source.id) void learn(source.id, songs);
}

/** Shuffle, or anything else that plays this list its own way. */
export const leaveFlow = () => void (flow.playing && setPlaying(''));
