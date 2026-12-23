import { mergeSongRows,nextPage,mirrorWriteAllowed } from './library-recovery.ts';
const a={video_id:'track1',title:'Same song',artists:'Artist'};
const b={...a,video_id:'track2'};
const c={...a,video_id:'track3'};
const all=mergeSongRows([a],[a,b],[],[c]);
if(all.length!==3||all[0]!==a||all[1]!==b||all[2]!==c) throw Error('lost distinct version or duplicate');
if(nextPage(new Set(['a']),'a')||!nextPage(new Set(['a']),'b')||nextPage(new Set(),undefined))throw Error('pagination guard');
if(mirrorWriteAllowed(1,true)||mirrorWriteAllowed(0,false)||mirrorWriteAllowed(NaN,true)||!mirrorWriteAllowed(0,true))throw Error('partial/account-switched mirror must not publish');
console.log('library recovery identity and mirror checks passed');
