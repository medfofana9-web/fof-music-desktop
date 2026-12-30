import assert from 'node:assert/strict';
import { currentDeviceArtist, deviceArtistSongs, matchesDeviceArtist } from './device-artist.ts';
import type { SongItem } from './api';

const row = (id: string, artists: string, title = id, extra: Partial<SongItem> = {}): SongItem =>
	({ video_id: id, artists, title, ...extra });
const artist = currentDeviceArtist('Joé Dwèt Filé, Guest', [{ text: 'Joé Dwèt Filé', id: 'UCjoe' }]);
assert.deepEqual(artist, { name: 'Joé Dwèt Filé', id: 'UCjoe' });
assert.equal(matchesDeviceArtist(row('1', 'Joe Dwet File'), artist), true);
assert.equal(matchesDeviceArtist(row('2', 'Other, Joé Dwèt Filé'), artist), true);
assert.equal(matchesDeviceArtist(row('3', 'Joé Dwèt Filé & Guest'), artist), true);
assert.equal(matchesDeviceArtist(row('4', 'Joé Dwèt Filé Jr.'), artist), false);
assert.equal(matchesDeviceArtist(row('5', 'Joé Dwèt Filé', 'same name', { artist_id: 'UCother' }), artist), false);
assert.equal(matchesDeviceArtist(row('6', 'JDF', 'linked alias', { artist_id: 'UCjoe' }), artist), true);
assert.equal(matchesDeviceArtist(row('7', 'Guest & Joé Dwèt Filé', 'duet', { artist_runs: [{ text: 'Joé Dwèt Filé', id: 'UCother' }] }), artist), false);
assert.equal(matchesDeviceArtist(row('8', 'Earth, Wind & Fire'), { name: 'Earth, Wind & Fire' }), true);
assert.equal(matchesDeviceArtist(row('9', 'Other'), { name: '' }), false);
assert.deepEqual(currentDeviceArtist('Artist feat. Guest'), { name: 'Artist', id: undefined });
const d = row('download', artist.name, 'A');
const live = row('live', artist.name, 'A (Live)');
const file = row('LOCAL:imported', 'Joe Dwet File', 'B');
assert.deepEqual(deviceArtistSongs(artist, [d, live, row('bad', 'Other')], [d, file, row('FOFURL:faith', artist.name), row('unavailable', artist.name, 'C', { unavailable: true })]).map(s => s.video_id), ['download', 'live', 'LOCAL:imported']);
assert.equal(deviceArtistSongs(artist, Array.from({ length: 1300 }, (_, i) => row('song' + i, artist.name))).length, 1300);
assert.deepEqual(deviceArtistSongs({ name: 'None' }, [d]), []);
console.log('artist device catalogue matching passed');
