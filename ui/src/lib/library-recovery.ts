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
