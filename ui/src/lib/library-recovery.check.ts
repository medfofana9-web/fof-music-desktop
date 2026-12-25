import { mergeSongRows,nextPage,mirrorWriteAllowed,offlineLikedKey,offlineCollectionKey,offlineCollectionRows,verifiedYoutubeAccount } from './library-recovery.ts';
const a={video_id:'track1',title:'Same song',artists:'Artist'};
const b={...a,video_id:'track2'};
const c={...a,video_id:'track3'};
const all=mergeSongRows([a],[a,b],[],[c]);
if(all.length!==3||all[0]!==a||all[1]!==b||all[2]!==c) throw Error('lost distinct version or duplicate');
if(nextPage(new Set(['a']),'a')||!nextPage(new Set(['a']),'b')||nextPage(new Set(),undefined))throw Error('pagination guard');
if(mirrorWriteAllowed(1,true)||mirrorWriteAllowed(0,false)||mirrorWriteAllowed(NaN,true)||!mirrorWriteAllowed(0,true))throw Error('partial/account-switched mirror must not publish');
const ownerA=offlineLikedKey('account-A'),ownerB=offlineLikedKey('account-B');
if(!ownerA||!ownerB||ownerA===ownerB||offlineCollectionKey('VLLM','account-A')!==ownerA||
 offlineCollectionKey('LM',null)!==null||offlineCollectionKey(ownerA,'account-B')!==null||
 offlineCollectionKey(ownerA,'account-A')!==ownerA||offlineCollectionKey('VLPLtest','account-B')!=='PLtest')
 throw Error('offline liked membership must never use the legacy or another account list');
if(offlineCollectionRows(true,undefined,[a,b]).length!==0||
 offlineCollectionRows(true,[a],[a,b]).length!==1||offlineCollectionRows(false,undefined,[a,b]).length!==2)
 throw Error('unknown offline collection must not show all device songs');
console.log('library recovery identity, account-scoped offline membership and mirror checks passed');

const emailOnly = { signedIn: true, email: 'shared@example.invalid' };
if(verifiedYoutubeAccount(emailOnly)!==null ||
 verifiedYoutubeAccount({...emailOnly,channelId:'one',selectionRequired:true})!==null ||
 verifiedYoutubeAccount({...emailOnly,channelId:'one'})!=='channel:one' ||
 verifiedYoutubeAccount({...emailOnly,channelId:'two'})!=='channel:two' ||
 verifiedYoutubeAccount({...emailOnly,handle:'@one'})!=='handle:@one' ||
 verifiedYoutubeAccount({...emailOnly,signedIn:false,channelId:'one'})!==null)
 throw Error('an email or unselected channel must not authorize account-specific sync');
console.log('verified YouTube channel identity checks passed');
