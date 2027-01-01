import assert from 'node:assert/strict';
import { readLibraryCatalog, playlistSources, filterLibraryTracks } from './library-catalog.ts';
import { uniqueSongs } from './samesong.ts';
import { matchesDeviceArtist } from './device-artist.ts';
import type { BrowseItem, SongItem } from './api';

const song = (id: string, title: string, artists = 'Nova Reyes', extra: Partial<SongItem> = {}): SongItem => ({ video_id: id, title, artists, ...extra });
const list = (id: string): BrowseItem => ({ id, title: id, kind: 'playlist' });
const lists = ['VLLM','VLSE','FEmusic_liked_videos','LIMUSIC_ON_REPEAT','VLRDmix','VLPLone','PLone','LOCALPLAYLIST:two','VLPLbroken','VLPLlast'].map(list);
assert.deepEqual(playlistSources(lists).map(x => x.id), ['VLPLone','LOCALPLAYLIST:two','VLPLbroken','VLPLlast']);

const liked = song('liked','Liked song');
const saved = song('saved','Saved song');
const sundial = song('sun','Sun-Dial','Nova Reyes',{artist_id:'UCnova', duration:'3:25'});
const download = song('download','Download only');
const calls: string[] = [];
const reader = {
	list: async () => lists,
	localLists: async () => [list('LOCALPLAYLIST:two')],
	open: async (id: string) => {
		calls.push(id);
		switch(id) {
			case 'VLLM': return { items: [liked], continuation: 'liked2' };
			case 'FEmusic_liked_videos': return { items: [liked,saved] };
			case 'VLPLone': return { items: [liked], continuation: 'p2' };
			case 'LOCALPLAYLIST:two': return { items: [sundial, song('local','Local playlist only')] };
			case 'VLPLbroken': throw Error('Not available');
			case 'VLPLlast': return { items: [song('last','Last playlist only')] };
			default: throw Error(id);
		}
	},
	more: async (token: string) => {
		calls.push(token);
		if (token === 'liked2') return { items: [song('liked2','Another liked track')] };
		if (token === 'p2') return { items: [], continuation: 'p3' };
		if (token === 'p3') return { items: [sundial, saved], continuation: 'p4' };
		if (token === 'p4') return { items: [sundial, song('deep','Deep playlist track')] };
		throw Error(token);
	}
};
const changes: string[][] = [];
const result = await readLibraryCatalog(reader, true, snapshot => changes.push(snapshot.rows.map(s => s.video_id)));
assert.deepEqual(result.rows.map(s => s.video_id), ['liked','liked2','saved','sun','deep','local','last']);
assert.deepEqual(result.failed, ['VLPLbroken']);
assert.equal(calls.filter(c => c === 'VLPLone').length,1);
assert.equal(result.rows.filter(s=>s.video_id==='sun').length,1);
assert.ok(changes.some(x=>x.includes('sun')) && changes.at(-1)?.includes('last'));
const merged = uniqueSongs([...result.rows, download, sundial, song('remix','Sun-Dial (Remix)')]);
assert.deepEqual(filterLibraryTracks(merged,'sundial').map(s=>s.video_id), ['sun','remix']);
assert.equal(filterLibraryTracks(merged,'SUN DIAL NOVA').length,2);
assert.equal(filterLibraryTracks([song('a','Café du Soleil')],'cafe').length,1);
assert.equal(filterLibraryTracks([song('a','你好')],'你好').length,1);
assert.equal(filterLibraryTracks(merged,'download only')[0].video_id,'download');
assert.equal(merged.filter(s=>matchesDeviceArtist(s,{name:'Nova Reyes',id:'UCnova'})).length, merged.length);
const offline = await readLibraryCatalog(reader, false, () => {});
assert.deepEqual(offline.rows.map(s=>s.video_id),['sun','local']);
let live = true, emitted = 0;
await readLibraryCatalog(reader, true, () => { emitted++; live = false; }, () => live);
assert.equal(emitted,1,'cancelled account cannot publish later results');
const repeated = await readLibraryCatalog({ ...reader, open: async () => ({items:[liked],continuation:'x'}), more: async () => ({items:[],continuation:'x'}), list: async()=>[] },true,()=>{});
assert.equal(repeated.failed.length,2,'looping tokens report partial results');
const fallback = await readLibraryCatalog({...reader,list:async()=>{throw Error('offline');}},true,()=>{});
assert.ok(fallback.rows.some(s=>s.video_id==='local') && fallback.failed.includes('playlists'));
console.log('library catalog: playlist-only, all pages, duplicate rows, downloads, search, artists, partial failure, cancellation, signed-out, continuation loops');
