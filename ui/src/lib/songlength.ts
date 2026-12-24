// How long the playing song really is. The iPhone's own player can time a YouTube song at twice its
// length: the bar then crawls to the middle, the song ends, and silence plays out the other half.
// The song's listed length decides whenever the two plainly disagree.

/** "3:05" or "1:02:03" or "185" in seconds; 0 when there is nothing to read. */
export function secs(text: string | number | null | undefined): number {
	if (typeof text === 'number') return Number.isFinite(text) && text > 0 ? text : 0;
	const parts = (text ?? '').trim().split(':');
	if (!parts[0] || parts.length > 3 || parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) return 0;
	return parts.reduce((sum, p) => sum * 60 + Number(p), 0);
}

/** The length to show and end on. The player's own is finer (it has the fractions), so it stands
 *  unless it is more than a third off what the song says it is. */
export function realLength(player: number, listed: number): number {
	if (!(listed > 1)) return player;
	if (!Number.isFinite(player) || player <= 0) return player;
	return Math.abs(player - listed) / listed > 0.34 ? listed : player;
}

/** The song is over but the player thinks it has more to go: it is playing silence. The native side
 *  ends such a song 0.75 s past its length; this is for when it didn't know the length. */
export const ranOut = (position: number, player: number, listed: number): boolean =>
	listed > 1 && player > listed * 1.34 && position >= listed + 1.5;
