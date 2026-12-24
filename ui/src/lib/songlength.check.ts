// node --experimental-strip-types ui/src/lib/songlength.check.ts
import { ranOut, realLength, secs } from './songlength.ts';
const eq = (a: unknown, b: unknown, what: string) => {
	if (a !== b) throw new Error(`${what}: ${a} is not ${b}`);
};
eq(secs('3:05'), 185, 'clock');
eq(secs('1:02:03'), 3723, 'hours');
eq(secs('185'), 185, 'plain seconds');
eq(secs(undefined), 0, 'nothing');
eq(secs('LIVE'), 0, 'words');
// "The Most": the player said 6:09 for a 3:05 song.
eq(realLength(369.3, 185), 185, 'doubled');
eq(realLength(184.66, 185), 184.66, "the player's own fractions stand");
eq(realLength(369.3, 0), 369.3, 'no listed length yet');
eq(realLength(0, 185), 0, 'nothing reported yet');
eq(ranOut(185.2, 369.3, 185), false, 'the last note still rings');
eq(ranOut(186.6, 369.3, 185), true, 'silence');
eq(ranOut(186.6, 187, 185), false, 'an honest player ends by itself');
eq(ranOut(500, 1000, 0), false, 'unknown length never cuts a song off');
console.log('ok');
