// Self-check for the FOF features' pure logic (src/lib/fof/). Run by `pnpm test`:
//     node --experimental-strip-types ui/src/lib/fof-features.check.ts
import assert from 'node:assert/strict';
import { URL_PREFIX, idUrl, playableUrl, resumeAt, spokenSong, urlId, clock } from './fof/media.ts';
import { DEFAULTS, alerts, next, times } from './fof/prayers.ts';
import { barrettEpisodes, has, mergeReciters, parseRef, qref, surahUrl, verseAt } from './fof/quran.ts';
import { TOPICS, daily, gradeOf, shape, spoken, topicBooks, wordsAt } from './fof/hadith.ts';

// FOFURL ids: https only, round-trip, the same rules as src-tauri/src/fof.rs `url_of`.
const u = 'https://server8.mp3quran.net/afs/067.mp3';
const id = urlId(u)!;
assert.ok(id.startsWith(URL_PREFIX));
assert.equal(idUrl(id), u);
assert.equal(idUrl(urlId('http://podcasts.muslimcentral.com/a.mp3')!), 'https://podcasts.muslimcentral.com/a.mp3');
for (const bad of ['file:///etc/passwd', 'https://127.0.0.1/x.mp3', 'https://localhost/a.mp3', 'https://u:p@x.org/a.mp3', 'https://x.org/a b.mp3', 'javascript:alert(1)'])
	assert.equal(urlId(bad), null, bad);
assert.ok(playableUrl('https://www.buzzsprout.com/1764986/episodes/8392588-1-the-opening-al-fatihah.mp3'));
assert.equal(idUrl('FOFURL:%%%'), null);
const row = spokenSong({ url: u, title: 'Al-Mulk', artist: 'Mishary Alafasy', duration: 416, kind: 'quran' })!;
assert.equal(row.video_id, id);
assert.equal(row.duration, '6:56');
assert.equal(clock(3723), '1:02:03');
assert.equal(resumeAt({ t: 5, d: 100 }), 0);
assert.equal(resumeAt({ t: 95, d: 100 }), 0);
assert.equal(resumeAt({ t: 61.7, d: 3000 }), 61);

// Prayer times: Indianapolis, a winter day. Order holds and the times land where they should.
const day = new Date(2026, 11, 12, 9, 0);
const t = times(day, DEFAULTS);
assert.deepEqual(t.map((x) => x.name), ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha']);
for (let i = 1; i < t.length; i++) assert.ok(t[i].at! > t[i - 1].at!);
const hour = (ms: number) => new Date(ms).getHours() + new Date(ms).getMinutes() / 60;
if (Intl.DateTimeFormat().resolvedOptions().timeZone === 'America/Indiana/Indianapolis') {
	assert.ok(hour(t[1].at!) > 12 && hour(t[1].at!) < 13.2, 'Dhuhr just after noon');
	assert.ok(hour(t[3].at!) > 17 && hour(t[3].at!) < 17.6, 'Maghrib about 5:20 pm');
}
assert.equal(alerts({ ...DEFAULTS, enabled: false }).length, 0);
const list = alerts({ ...DEFAULTS, enabled: true, early: 10 }, +day, 2);
assert.ok(list.length >= 8 && list.length <= 10);
assert.ok(list.every((a) => a.at > +day && a.id.startsWith('prayer-')));
assert.ok(list[0].title.endsWith('in 10 minutes'));
assert.ok(next(DEFAULTS, +day));

// Quran: the web app's reciter order, its refs, and its URLs.
const recs = mergeReciters([{ name: 'Mishary Alafasy', moshaf: [{ name: "Rewayat Hafs A'n Assem", server: 'https://server8.mp3quran.net/afs/', surah_list: '1,2' }] }, { name: 'Yasser Al-Dosari', moshaf: [{ name: "Rewayat Hafs A'n Assem", server: 'https://server11.mp3quran.net/yasser/', surah_list: '1,67' }] }], []);
assert.equal(recs[0].name, 'Imam Feysal Mohammed');
assert.equal(recs[1].name, 'Sean Barrett');
assert.ok(!recs.some((r) => r.id.includes('server8')), 'Alafasy is already a verse-by-verse reciter');
const yasser = recs.find((r) => r.name === 'Yasser Al-Dosari')!;
assert.equal(surahUrl(yasser, 67), 'https://server11.mp3quran.net/yasser/067.mp3');
assert.ok(has(yasser, 67) && !has(yasser, 2) && has(recs[2], 2));
assert.equal(surahUrl(recs[0], 36), 'https://archive.org/download/imam-faisal-muhammad/036.mp3');
assert.deepEqual(parseRef(qref('mq:https://server11.mp3quran.net/yasser', 67, 3)), { surah: 67, verse: 3, reciter: 'mq:https://server11.mp3quran.net/yasser' });
assert.equal(parseRef('quran:x'), null);
assert.equal(barrettEpisodes().length, 116);
assert.ok(barrettEpisodes().every((e) => urlId(e.url)));
assert.equal(verseAt([[0, 4000], [4000, 9000], [9000, 15000]], 9500), 3);

// Hadith: shapes, topics, the daily rotation, and the narrator's reading.
const h = shape('abudawud', [{ hadithnumber: 1, text: '  Narrated  Abu:Hurayrah ', grades: [{ name: 'Al-Albani', grade: 'Sahih (Albani)' }] }, { hadithnumber: 2, text: ' ' }], null);
assert.equal(h.length, 1);
assert.equal(h[0].g, 'Sahih');
assert.equal(h[0].en, 'Narrated Abu: Hurayrah');
assert.equal(gradeOf(undefined), '');
assert.ok(TOPICS.every(([k]) => topicBooks(k).length > 0), 'every topic has books');
assert.ok(['nawawi', 'qudsi'].includes(daily(+day).k));
assert.equal(spoken('The Prophet (ﷺ) said'), 'The Prophet, peace be upon him, said');
assert.ok(wordsAt('Abu Hurayrah reported: The Messenger of Allah (ﷺ) said: "Whoever believes in Allah and the Last Day, let him speak good."') > 0);
console.log('ok');
