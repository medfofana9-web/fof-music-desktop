// node --experimental-strip-types ui/src/lib/samesong.check.ts
import { songKey, uniqueSongs } from './samesong.ts';
let n = 0;
const s = (title: string, artists: string, duration?: string) => ({ video_id: `v${n++}`, title, artists, duration });
const count = (want: number, what: string, ...rows: ReturnType<typeof s>[]) => {
	const got = uniqueSongs(rows).length;
	if (got !== want) throw new Error(`${what}: ${got} shown, not ${want}`);
};
// What went missing.
count(3, 'Arabic titles', s('سورة الرحمن', 'Mishary'), s('سورة يس', 'Mishary'), s('سورة الملك', 'Mishary'));
count(2, 'Chinese titles', s('愛', 'X'), s('夢', 'X'));
count(2, 'accents are letters', s('Été', 'Stromae'), s('Ète', 'Stromae'));
count(2, 'titles that are only signs', s('???', 'A'), s('...', 'A'));
count(2, 'Arabic artists', s('Intro', 'مشاري'), s('Intro', 'ماهر'));
// Separate video IDs stay visible even when a normalized title and artist match.
count(2, 'music video', s('Splashin', 'Rich The Kid', '2:01'), s('Splashin (Official Video)', 'Rich The Kid', '2:09'));
count(2, 'official audio', s('Mon Bebe', 'KiDi'), s('Mon Bebe [Official Audio]', 'KiDi, Tyga'));
count(2, 'Arabic video', s('يا نور', 'Artist', '3:00'), s('يا نور (Official Video)', 'Artist', '3:05'));
count(2, 'remix', s('Ye', 'Burna Boy'), s('Ye (Remix)', 'Burna Boy'));
count(2, 'a much longer cut', s('Gouyad Therapy', 'DJ', '4:00'), s('Gouyad Therapy', 'DJ', '9:30'));
count(2, 'matching titles and durations', s('Same', 'Artist', '3:00'), s('Same', 'Artist', '3:00'));
const twice = s('A', 'B');
count(1, 'one id once', twice, twice);
count(1, 'same ID with different metadata', twice, {...twice, title: 'Updated'});
if (songKey(s('!!!', 'A')) !== '') throw new Error('nothing to compare by');
console.log('ok');
