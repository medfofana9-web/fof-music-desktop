// DEV ONLY (see tauri-core-mock.ts). Invented catalogue, plausibly shaped, for layout screenshots.
/* eslint-disable @typescript-eslint/no-explicit-any */

type Any = any;

function cover(seed: number, label = ''): string {
	const h1 = (seed * 67) % 360;
	const h2 = (h1 + 40 + ((seed * 13) % 80)) % 360;
	const style = seed % 4;
	const shapes = [
		`<circle cx="270" cy="150" r="120" fill="hsl(${h2} 85% 62%)" opacity=".85"/><circle cx="110" cy="300" r="80" fill="hsl(${(h1 + 180) % 360} 70% 70%)" opacity=".55"/>`,
		`<rect x="0" y="230" width="400" height="170" fill="hsl(${h2} 70% 30%)"/><circle cx="200" cy="230" r="95" fill="hsl(${(h2 + 20) % 360} 90% 65%)"/>`,
		`<path d="M0 400 L200 90 L400 400Z" fill="hsl(${h2} 75% 55%)" opacity=".9"/><path d="M60 400 L260 180 L400 330 L400 400Z" fill="hsl(${(h1 + 200) % 360} 60% 25%)" opacity=".8"/>`,
		`<g opacity=".8">${Array.from({ length: 7 }, (_, i) => `<rect x="${i * 60 - 20}" y="0" width="28" height="400" fill="hsl(${(h2 + i * 9) % 360} 80% ${45 + i * 4}%)" transform="rotate(18 200 200)"/>`).join('')}</g>`
	][style];
	const text = label
		? `<text x="28" y="368" font-family="Helvetica,Arial" font-size="26" font-weight="700" letter-spacing="2" fill="rgba(255,255,255,.88)">${label.toUpperCase().replace(/&/g, '')}</text>`
		: '';
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${h1} 65% 22%)"/><stop offset="1" stop-color="hsl(${h2} 70% 42%)"/></linearGradient></defs><rect width="400" height="400" fill="url(#g)"/>${shapes}${text}</svg>`;
	return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const ARTISTS = [
	'Nova Reyes', 'The Velvet Hours', 'Kairo', 'Amara Lane', 'Midnight Atlas', 'Jules Okafor',
	'Saint Lucia Blue', 'Odessa June', 'Low Tide Club', 'Marcus Vale'
];
const ALBUMS = [
	['Afterglow', 0], ['Neon Psalms', 1], ['Paper Suns', 2], ['Gold Coast Tapes', 3],
	['静かな夜', 4], ['Heavy Water', 5], ['Lantern Season', 6], ['Saltlines', 7],
	['City of Small Hours', 8], ['Fever Dream Choir', 9], ['Run Toward the Light', 0], ['Velvet', 1]
] as const;
const WORDS = [
	'Golden', 'Midnight', 'Satellite', 'Honey', 'Paper', 'Fire', 'Ocean', 'Motion', 'Ghost',
	'Summer', 'Neon', 'Signal', 'Heartbeat', 'River', 'Static', 'Sugar', 'Glass', 'Velvet', 'Dawn',
	'Echo', 'Gravity', 'Wildflower', 'Chrome', 'Silver'
];
const SECOND = ['Lights', 'Hours', 'Drive', 'Rain', 'Runner', 'Season', 'Bloom', 'Waves', 'Kiss', 'Theory', 'Avenue', 'Skies'];

const covers = ALBUMS.map((a, i) => cover(i + 3, i % 3 === 0 ? a[0] : ''));
const vid = (n: number) => `mock${String(n).padStart(7, '0')}`;

export const songs = Array.from({ length: 1200 }, (_, n) => {
	const ai = n % ALBUMS.length;
	const [album, artistIdx] = ALBUMS[ai];
	const title =
		n === 0
			? 'Golden Hour (Extended Version) [feat. Amara Lane]'
			: `${WORDS[(n * 7) % WORDS.length]} ${SECOND[(n * 5) % SECOND.length]}`;
	const secs = 150 + ((n * 37) % 160);
	return {
		video_id: vid(n),
		title,
		artists: ARTISTS[artistIdx],
		artist_id: `UCartist${artistIdx}`,
		artist_runs: [{ text: ARTISTS[artistIdx], id: `UCartist${artistIdx}` }],
		album,
		album_id: `MPREalbum${ai}`,
		year: String(2016 + (ai % 9)),
		duration: `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`,
		thumbnail: covers[ai],
		explicit: n % 5 === 1,
		play_count: `${(n * 13) % 90 + 1}M`
	};
});

const songCard = (s: (typeof songs)[number]) => ({
	kind: 'song',
	id: s.video_id,
	title: s.title,
	subtitle: s.artists,
	thumbnail: s.thumbnail,
	duration: s.duration,
	albumId: s.album_id,
	artistRuns: s.artist_runs,
	explicit: s.explicit
});
const albumCard = (i: number) => ({
	kind: 'album',
	id: `MPREalbum${i}`,
	title: ALBUMS[i][0],
	subtitle: `Album • ${ARTISTS[ALBUMS[i][1]]} • ${2016 + (i % 9)}`,
	thumbnail: covers[i],
	explicit: i % 4 === 1
});
const artistCard = (i: number) => ({
	kind: 'artist',
	id: `UCartist${i}`,
	title: ARTISTS[i],
	subtitle: `${(i * 3 + 2) % 9 + 1}.${i}M monthly audience`,
	thumbnail: cover(i + 40)
});
const PLAYLISTS = [
	['Gouyad After Dark', 36], ['Heavy Thoughts', 80], ['African Gold', 100], ['Island Energy', 38],
	['Motherland', 100], ['Pressure', 80], ['After Hours', 60], ['Locked In', 50]
] as const;
const playlistCard = (i: number) => ({
	kind: 'playlist',
	id: `VLPLmock${i}`,
	title: PLAYLISTS[i][0],
	subtitle: `FOF Listener • ${PLAYLISTS[i][1]} tracks`,
	thumbnail: (window as any).__covers?.[i] ?? cover(i + 20, PLAYLISTS[i][0])
});

const now = songs[0];
const NOW = {
	videoId: now.video_id,
	title: now.title,
	artists: now.artists,
	artistId: now.artist_id,
	artistRuns: now.artist_runs,
	thumbnail: now.thumbnail,
	duration: now.duration,
	album: now.album,
	streamClient: 'WEB_REMIX',
	rating: 'like'
};

const LYRICS = [
	'City lights are fading slow',
	'Painted gold on the window',
	'Every word you never said',
	'Rings like music in my head',
	'Hold me through the golden hour',
	'Let the evening turn to flower',
	'We were young and we were sure',
	'Nothing ever felt so pure',
	'Hold me through the golden hour',
	'Every second, every power',
	'Turn the radio up loud',
	'Lose ourselves inside the crowd',
	'And if the morning never comes',
	'We will dance until we’re done'
];

let position = 74;
let nowState: Any = NOW;
let queueState: Any = null;
const emit = (event: string, payload: Any) => (window as Any).__FOF_MOCK_EMIT__?.(event, payload);

// FOF features (routes/fof): what the phone's own storage holds in this invented world.
const OFFLINE = {
	items: [
		...Array.from({ length: 14 }, (_, i) => ({ track: `t${i * 3}`, owner: 'mock-owner', bytes: 4.1e6 + i * 3.3e5, legacy: false, title: '', artist: '' })),
		...Array.from({ length: 9 }, (_, i) => ({ track: `t${i * 3 + 1}`, owner: '', bytes: 5.2e6 + i * 2e5, legacy: true, title: '', artist: '' }))
	],
	bytes: 0,
	legacyBytes: 0
};
OFFLINE.bytes = OFFLINE.items.filter((i) => !i.legacy).reduce((a, i) => a + i.bytes, 0);
OFFLINE.legacyBytes = OFFLINE.items.filter((i) => i.legacy).reduce((a, i) => a + i.bytes, 0);
// "Keep library downloaded" (yt_offline.rs): most of the library on the phone, a few failures, an
// album still coming down.
const YT = (() => {
	const tracks = songs.slice(0, 1040).map((s, i) => ({
		videoId: s.video_id, title: s.title, artists: s.artists, album: s.album ?? '', duration: s.duration ?? '', thumbnail: s.thumbnail ?? '',
		status: i < 1009 ? 'done' : i < 1012 ? 'failed' : 'queued', bytes: i < 1009 ? 3.6e6 + ((i * 7919) % 2.4e6) : 0, art: '',
		error: i >= 1009 && i < 1012 ? 'Not available to download' : '', manual: false
	}));
	return {
		prefs: { keepLibrary: true, wifiOnly: true, capBytes: 0 },
		tracks,
		collections: [
			{ id: 'LM', kind: 'liked', title: 'Liked songs', subtitle: '', thumbnail: '', auto: true, done: 894, total: 895, failed: 1 },
			{ id: 'PLmock0', kind: 'playlist', title: PLAYLISTS[0]?.[0] ?? 'Late Night Drive', subtitle: '', thumbnail: cover(91), auto: true, done: 120, total: 120, failed: 0 },
			{ id: 'OLAKmock1', kind: 'album', title: ALBUMS[0][0], subtitle: ARTISTS[0], thumbnail: covers[0], auto: true, done: 9, total: 12, failed: 0 },
			{ id: 'PLmock2', kind: 'playlist', title: 'Sunday Morning', subtitle: '', thumbnail: cover(77), auto: false, done: 48, total: 48, failed: 0 },
			{ id: 'OLAKmock3', kind: 'album', title: ALBUMS[1][0], subtitle: ARTISTS[1], thumbnail: covers[1], auto: true, done: 14, total: 14, failed: 0 },
			{ id: 'PLmock4', kind: 'playlist', title: 'Gym', subtitle: '', thumbnail: cover(55), auto: true, done: 2, total: 37, failed: 2 }
		],
		bytes: tracks.reduce((a, t) => a + t.bytes, 0),
		active: [songs[1012].video_id, songs[1013].video_id],
		waiting: ''
	};
})();

const NIGHTS = [0, 1, 2].map((d) => {
	const start = new Date();
	start.setDate(start.getDate() - d - 1);
	start.setHours(22, 40 - d * 12, 0, 0);
	return { id: `night-${d}`, info: { start: +start, end: +start + (7.4 - d * 0.6) * 3600e3, sound: 'soft-rain', title: 'Soft rain' }, clips: Array.from({ length: 5 - d }, (_, i) => `/mock/Documents/sleep/night-${d}/clip-${i + 1}.m4a`) };
});

export async function mockInvoke(cmd: string, args: Record<string, Any>): Promise<Any> {
	switch (cmd) {
		// Library writes, for the tests: `__song` answers a single song, `__writes` keeps what was sent.
		case 'song':
			return (window as Any).__song?.(args.videoId) ?? null;
		case 'rate':
		case 'set_song_saved':
			((window as Any).__writes ??= []).push([cmd, args.videoId ?? args.token, args.rating]);
			return null;
		case 'listen_identify':
			await new Promise((r) => setTimeout(r, (globalThis as Any).__listenDelay ?? 1500));
			return { title: 'Golden Hour', artist: 'Nova Reyes', album: 'Afterglow' };
		case 'listen_cancel':
			return null;
		case 'flow_known':
			if ((window as Any).__noflow) throw 'Command flow_known not found';
			return Object.fromEntries((args.ids as string[]).filter((i) => (window as Any).__traits?.[i]).map((i) => [i, (window as Any).__traits[i]]));
		case 'flow_measure': {
			const w = window as Any;
			const turn = (w.__flowTurn = (w.__flowTurn ?? 0) + 1);
			(async () => {
				for (const id of args.ids as string[]) {
					await new Promise((r) => setTimeout(r, w.__flowPace ?? 60));
					if (w.__flowTurn !== turn) return;
					const h = [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7);
					(w.__traits ??= {})[id] = { bpm: 78 + (h % 78), sure: 0.4, energy: ((h * 7) % 100) / 100 };
					emit('flow-song', { videoId: id, traits: w.__traits[id] });
				}
				if (args.ids.length) emit('flow-done', null);
			})();
			return null;
		}
		case 'flow_set':
			(window as Any).__flow = args.on;
			return null;
		case 'flow_order': {
			(window as Any).__orders = [...((window as Any).__orders ?? []), args.ids];
			if (!queueState) return null;
			const at = queueState.currentIndex + 1;
			const rest = queueState.items.slice(at).sort((a: Any, b: Any) => args.ids.indexOf(a.video_id) - args.ids.indexOf(b.video_id));
			queueState = { ...queueState, items: [...queueState.items.slice(0, at), ...rest] };
			emit('queue-changed', queueState);
			return null;
		}
		case 'start_radio': {
			const w = window as Any;
			(w.__radios ??= []).push(args);
			await new Promise((r) => setTimeout(r, 500));
			if (w.__radioFails) throw w.__radioFails;
			if (!args.keep && args.id !== nowState.videoId && !w.__radioSilent)
				setTimeout(() => emit('now-playing', (nowState = { ...nowState, videoId: 'radio1', title: 'First radio song', artists: 'Someone' })), 400);
			return null;
		}
		case 'play': {
			const w = window as Any;
			(w.__plays ??= []).push(args.item.video_id);
			await new Promise((r) => setTimeout(r, w.__playDelay ?? 400));
			if (w.__refuse?.(args.item.video_id, w.__plays.length)) {
				emit('playback-error', { videoId: args.item.video_id, message: 'no client could resolve a playable stream for ' + args.item.video_id });
				return null;
			}
			nowState = { ...nowState, videoId: args.item.video_id, title: args.item.title, artists: args.item.artists, thumbnail: args.item.thumbnail, artistRuns: undefined };
			emit('now-playing', nowState);
			return null;
		}
		case 'play_playlist': {
			const items = (args.items ?? []) as Any[];
			const start = Math.max(0, Math.min(items.length - 1, Number(args.start) || 0));
			const it = items[start];
			if (!it) return null;
			nowState = {
				videoId: it.video_id,
				title: it.title,
				artists: it.artists,
				thumbnail: it.thumbnail,
				duration: it.duration,
				album: it.album,
				streamClient: String(it.video_id).startsWith('FOFURL:') ? 'FOFURL' : 'WEB_REMIX',
				rating: 'indifferent',
				isEpisode: String(it.video_id).startsWith('FOFURL:')
			};
			queueState = { items, currentIndex: start, shuffle: false, repeat: 'off', sourceName: args.sourceName, sourceId: args.sourceId, autoplay: true };
			position = 0;
			emit('now-playing', nowState);
			emit('queue-changed', queueState);
			emit('playback-state', 'playing');
			emit('duration', 240);
			return null;
		}
		case 'fof_offline_list':
			return OFFLINE;
		case 'yt_offline_state':
			return YT;
		case 'yt_offline_set_prefs':
			Object.assign(YT.prefs, args.prefs);
			return YT.prefs;
		case 'fof_sleep_nights':
			return NIGHTS;
		case 'fof_fetch_feed':
			return '';
		case 'fof_import_files':
			return { dir: '/mock/Imported', files: [], skipped: 0 };
		case 'fof_offline_download':
			await new Promise((r) => setTimeout(r, 1500));
			return { track: args.track, owner: args.owner, bytes: 4.4e6, legacy: false, title: '', artist: '' };
		case 'get_playback':
			return {
				speed: 1,
				semitones: 0,
				reverb: { enabled: false, mix: 0.25, room: 0.5, damping: 0.5, width: 1, preset: 'room' },
				now: nowState,
				paused: false,
				position,
				duration: 213,
				volume: 80
			};
		case 'playback_clock':
			return position;
		case 'get_queue':
			if (queueState) return queueState;
			return {
				items: songs.slice(0, 1200),
				currentIndex: 0,
				shuffle: false,
				repeat: 'off',
				sourceName: 'Late Night Drive',
				sourceId: 'VLPLmock0',
				autoplay: true
			};
		case 'get_account':
			return { signedIn: true, name: 'FOF Listener', handle: '@fof', thumbnail: cover(90), canSwitch: false };
		case 'get_account_identities':
		case 'get_google_accounts':
			return [];
		case 'get_settings':
			return {};
		case 'get_home':
		case 'get_home_more':
			if (cmd === 'get_home_more') return { chips: [], sections: [] };
			return {
				chips: ['Energize', 'Relax', 'Feel good', 'Workout', 'Commute', 'Focus', 'Party', 'Romance'].map(
					(title, i) => ({ title, params: `chip${i}` })
				),
				sections: [
					{ title: 'Quick picks', kind: 'songs', items: songs.slice(1, 17).map(songCard) },
					{ title: 'Listen again', items: [0, 1, 2, 3, 4, 5, 6, 7].map(albumCard) },
					{ title: 'Mixed for you', items: [0, 1, 2, 3, 4, 5].map(playlistCard) },
					{ title: 'Recommended artists', items: [0, 1, 2, 3, 4, 5, 6].map(artistCard) },
					{ title: 'New releases', items: [8, 9, 10, 11, 3, 5].map(albumCard) }
				]
			};
		case 'get_moods': {
			const tile = (title: string, color: string, i: number) => ({ title, color, params: 'mood' + i + title });
			return [
				{ title: 'For you', items: ['1990s', '2000s', 'Feel-good', 'Afrobeats'].map((x, i) => tile(x, ['#7b2d3b', '#2d4a7b', '#7b6a2d', '#2d7b55'][i], i)) },
				{ title: 'Moods & moments', items: ['Chill', 'Commute', 'Energize', 'Feel good', 'Focus', 'Party', 'Romance', 'Sleep'].map((x, i) => tile(x, ['#3a6ea5', '#c9a227', '#d0453e', '#4fae5b', '#8a5bd6', '#d94f9a', '#c2334d', '#3c4f8a'][i], i + 10)) },
				{ title: 'Genres', items: ['Hip-Hop', 'R&B', 'Pop', 'Gospel', 'Jazz', 'Soul'].map((x, i) => tile(x, ['#a33', '#539', '#3a5', '#a83', '#357', '#835'][i], i + 30)) }
			];
		}
		case 'get_live_now':
		case 'local_playlists':
		case 'readonly_playlists':
		case 'get_blocked_artists':
		case 'get_upload_albums':
		case 'get_library_subscriptions':
		case 'top_artists':
			return [0, 1, 2, 3, 4, 5].map((i) => ({ id: `UCartist${i}`, name: ARTISTS[i], plays: 40 - i * 5 }));
		case 'play_counts':
		case 'playlist_index':
		case 'sync_playlist_index':
		case 'get_mood_art':
			return {};
		case 'get_library':
			return [
				{ kind: 'playlist', id: 'VLLM', title: 'Liked Music', subtitle: 'Auto playlist • 1,204 songs', thumbnail: cover(77, 'Liked') },
				...PLAYLISTS.map((_, i) => playlistCard(i))
			];
		case 'radio_preview':
			return (window as Any).__radioOf?.(args.id, args.kind) ?? (window as Any).__radio ?? songs.slice(20, 60);
		case 'create_playlist':
			return 'PLnew';
		case 'add_to_playlist':
			(window as Any).__adds = [...((window as Any).__adds ?? []), [args.playlistId, args.videoId]];
			if ((window as Any).__live) return (window as Any).__live.add(args.playlistId, args.videoId);
			return true;
		case 'remove_from_playlist':
			(window as Any).__live?.remove(args.playlistId, args.setVideoId);
			return null;
		case 'move_in_playlist':
			(window as Any).__live?.move(args.playlistId, args.setVideoId, args.beforeSetVideoId);
			return null;
		case 'get_library_albums':
			return ALBUMS.map((_, i) => albumCard(i));
		case 'get_library_artists':
			return ARTISTS.map((_, i) => ({ ...artistCard(i), subtitle: `${(i * 7) % 40 + 3} songs` }));
		case 'get_playlist': {
			if ((window as Any).__page?.(args.playlistId ?? args.id)) return (window as Any).__page(args.playlistId ?? args.id);
			const id = String(args.playlistId ?? args.id ?? '');
			const i = Math.max(0, PLAYLISTS.findIndex((_, k) => id.includes(`PLmock${k}`)));
			const liked = id === 'VLLM' || id === 'LM';
			const own = (window as Any).__lists?.[PLAYLISTS[i][0]];
			if (id.startsWith('FEmusic_liked') && (window as Any).__saved) return { title: 'Songs', subtitle: '', items: (window as Any).__saved, owned: true };
			if (liked && (window as Any).__liked) return { title: 'Liked Music', subtitle: '', items: (window as Any).__liked, owned: true };
			if (own && !liked) return { title: PLAYLISTS[i][0], subtitle: '', items: [...own], owned: true, thumbnail: (window as any).__covers?.[i] };
			const items = id.startsWith('FEmusic_liked_videos') ? songs.slice(0, 400) : songs.slice(i * 3, i * 3 + (liked ? 120 : PLAYLISTS[i][1]));
			return {
				title: liked ? 'Liked Music' : id.startsWith('FEmusic') ? 'Songs' : PLAYLISTS[i][0],
				subtitle: `Playlist • FOF Listener • 2026`,
				thumbnail: liked ? cover(77, 'Liked') : (window as any).__covers?.[i] ?? cover(i + 20, PLAYLISTS[i][0]),
				description: 'Windows down, volume up. The songs that sound best after dark.',
				privacy: 'PRIVATE',
				items,
				owned: true,
				collaborative: false,
				contributor: false
			};
		}
		case 'get_playlist_more':
			return { items: [] };
		case 'get_playlist_suggestions':
			return { items: [] };
		case 'get_album': {
			if ((window as Any).__album) return (window as Any).__album(args.id);
			const i = Math.max(0, Number(String(args.browseId ?? args.id ?? '').replace(/\D/g, '')) || 0) % ALBUMS.length;
			return {
				title: ALBUMS[i][0],
				artist: ARTISTS[ALBUMS[i][1]],
				artistId: `UCartist${ALBUMS[i][1]}`,
				artistRuns: [{ text: ARTISTS[ALBUMS[i][1]], id: `UCartist${ALBUMS[i][1]}` }],
				subtitle: `Album • ${2016 + (i % 9)}`,
				secondSubtitle: '12 songs • 41 minutes',
				thumbnail: covers[i],
				items: songs.filter((s) => s.album_id === `MPREalbum${i}`).slice(0, 12),
				explicit: true,
				playlistId: `OLAKmock${i}`,
				inLibrary: i % 2 === 0,
				sections: [{ title: 'More by this artist', items: [1, 3, 5, 7].map(albumCard) }]
			};
		}
		case 'get_artist':
		case 'get_artist_appears_on': {
			const i = Number(String(args.channelId ?? args.browseId ?? args.id ?? '').replace(/\D/g, '')) % ARTISTS.length || 0;
			if (cmd === 'get_artist_appears_on') return [];
			if ((window as Any).__artistPage) return (window as Any).__artistPage(args.id);
			return {
				name: ARTISTS[i],
				thumbnail: cover(i + 40),
				avatar: cover(i + 40),
				description: 'Genre-blurring songwriter from Indianapolis.',
				subscribers: '1.2M',
				monthlyListeners: '8.4M monthly audience',
				channelId: `UCartist${i}`,
				subscribed: true,
				topSongs: songs.filter((s) => s.artist_id === `UCartist${i}`).slice(0, 5).map((s, k) => ({ ...s, play_count: ['78M', '14M', '5.9M', '2.1M', '880K'][k] })),
				topSongsId: `VLtop${i}`,
				sections: [
					{ title: 'Albums', items: ALBUMS.map((a, k) => [a, k] as const).filter(([a]) => a[1] === i).map(([, k]) => albumCard(k)).concat([albumCard(3), albumCard(6)]) },
					{ title: 'Singles & EPs', items: [7, 8, 9, 10].map(albumCard) },
					{ title: 'Fans might also like', items: [1, 2, 3, 4, 5].map(artistCard) }
				]
			};
		}
		case 'search_all':
			return {
				top: [artistCard(0)],
				songs: songs.slice(1, 7).map(songCard),
				albums: [0, 10, 3, 4].map(albumCard),
				artists: [0, 3, 6].map(artistCard),
				playlists: [0, 1, 2].map(playlistCard)
			};
		case 'search_videos':
			return songs.slice(40, 46).map((s) => ({ ...s, is_video: true }));
		case 'search':
			return songs.slice(1, 30);
		case 'search_cards':
			(window as Any).__asks = [...((window as Any).__asks ?? []), args.query];
			if ((window as Any).__cards) return (window as Any).__cards(args.query, args.category);
			return args.category === 'artists' ? [0, 1, 2].map(artistCard) : args.category === 'albums' ? [0, 1, 2, 3].map(albumCard) : [0, 1].map(playlistCard);
		case 'search_suggestions':
			return {
				queries: [
					{ text: `${args.query} live`, history: true },
					{ text: `${args.query} remix`, history: false },
					{ text: `${args.query} acoustic`, history: false }
				],
				items: [artistCard(0), songCard(songs[2])]
			};
		case 'get_lyrics':
		case 'choose_lyrics_source':
			return {
				source: 'lrclib',
				provider: 'LRCLIB',
				synced: true,
				instrumental: false,
				lines: LYRICS.map((text, i) => ({ time_ms: 52000 + i * 4200, end_time_ms: 52000 + i * 4200 + 4000, text })),
				pinned: false,
				offset_ms: 0
			};
		case 'get_history':
			return [
				{ title: 'Today', items: songs.slice(3, 15) },
				{ title: 'Yesterday', items: songs.slice(20, 30) }
			];
		case 'listening_stats': {
			const day = 86400000;
			const top = songs.slice(0, 10).map((song, i) => ({ song, plays: 60 - i * 5, secs: (60 - i * 5) * 200 }));
			return {
				secs: 412000,
				prevSecs: 380000,
				plays: 2210,
				songs: 640,
				newSongs: 120,
				artists: 88,
				days: Array.from({ length: 30 }, (_, i) => [new Date(Date.now() - (29 - i) * day).toISOString().slice(0, 10), 2000 + ((i * 1777) % 9000)]),
				hours: Array.from({ length: 24 }, (_, h) => Math.round(400 + 2000 * Math.max(0, Math.sin(((h - 6) / 24) * Math.PI * 2)))),
				topSongs: top,
				topArtists: ARTISTS.slice(0, 8).map((name, i) => ({ name, id: `UCartist${i}`, thumbnail: cover(i + 40), plays: 200 - i * 20, secs: (200 - i * 20) * 200 })),
				topAlbums: ALBUMS.slice(0, 8).map((a, i) => ({ id: `MPREalbum${i}`, title: a[0], artist: ARTISTS[a[1]], thumbnail: covers[i], plays: 150 - i * 15, secs: (150 - i * 15) * 200 })),
				firstSong: { song: songs[4], at: Date.now() - 300 * day },
				firstAt: Date.now() - 300 * day,
				streak: 12,
				bestStreak: 41
			};
		}
		case 'recap_hour_songs':
			return songs.slice(0, Number(args?.limit ?? 3)).map((song, i) => ({ song, plays: 20 - i, secs: 3000 }));
		case 'get_local_library':
			return { folders: [], albums: [], artists: [], songs: [], removed: [] };
		case 'link_state':
			return {
				status: 'off', error: null, server: '', selfName: 'iPhone', pairing: null, devices: [], player: null,
				track: null, isPlaying: false, canContinue: false, remote: false, prompt: null, matchTheme: false
			};
		case 'lt_get_state':
			return {
				status: 'disconnected', role: 'none', requesting: false, roomCode: null, myId: null, serverUrl: '',
				defaultServerUrl: '', autoAdmit: false, allowGuests: false, guestControl: false, users: [],
				currentTrack: null, queue: [], pendingJoins: [], suggestions: []
			};
		case 'auto_backup_status':
			return { schedule: { enabled: false }, error: null };
		case 'karaoke_engine_status':
			return { available: false, reason: 'unsupported' };
		case 'karaoke_model_status':
			return {};
		case 'release_notes':
			return [];
		case 'storage_usage':
			return { library: 1e7, audio: 3e8, karaoke: 0, models: 0, web: 2e6, other: 1e6 };
		case 'diagnostics':
		case 'diagnostics_summary':
			return '';
		case 'toggle_pause':
		case 'next_track':
		case 'prev_track':
			return null;
		default:
			return null;
	}
}

// Keep the scrubber moving like a real backend does.
setInterval(() => {
	position = (position + 1) % 213;
	(window as Any).__FOF_MOCK_EMIT__?.('position', { position });
}, 1000);
