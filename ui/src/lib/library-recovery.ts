/** Append only, dedupe by provider identity, never by title/artist. */
export function mergeSongRows<T extends {video_id: string}>(...groups: readonly T[][]): T[] {
 const result = new Map<string,T>();
 for(const group of groups) for(const row of group) if(row.video_id && !result.has(row.video_id)) result.set(row.video_id,row);
 return [...result.values()];
}
export function nextPage(seen: Set<string>, token: string | undefined): boolean {
 return !!token && !seen.has(token);
}

/** A partial or account-switched crawl must never replace a complete cloud mirror. */
export function mirrorWriteAllowed(skipped: number, sameAccount: boolean): boolean {
 return skipped === 0 && sameAccount;
}

/** Legacy "LM" is device-wide and cannot prove which account liked its tracks.
 * Scope new downloaded liked memberships, without touching the legacy index or audio. */
const LIKED_SCOPE = 'LM:account:';
export function offlineLikedKey(account: string | null | undefined): string | null {
 if (!account) return null;
 const key = LIKED_SCOPE + encodeURIComponent(account);
 return key.length <= 200 ? key : null;
}
export function offlineCollectionKey(raw: string, account: string | null | undefined): string | null {
 const id = raw.startsWith('VL') ? raw.slice(2) : raw;
 const liked = offlineLikedKey(account);
 if (id === 'LM') return liked;
 if (id.startsWith(LIKED_SCOPE)) return id === liked ? id : null;
 return id;
}

/** A missing kept collection isn't evidence that every file belongs to that collection. */
export function offlineCollectionRows<T>(requested: boolean, kept: T[] | undefined, device: T[]): T[] {
 return requested ? (kept ?? []) : device;
}

/** Google email is not a YouTube channel identity; several channels may share it. */
export function verifiedYoutubeAccount(a: { signedIn: boolean; selectionRequired?: boolean; channelId?: string | null; handle?: string | null; email?: string | null } | null | undefined): string | null {
 if (!a?.signedIn || a.selectionRequired) return null;
 const channel = a.channelId?.trim();
 const handle = a.handle?.trim();
 return channel ? 'channel:' + channel : handle ? 'handle:' + handle : null;
}
