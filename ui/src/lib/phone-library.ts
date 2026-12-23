import * as api from './api';

function pack(t:api.SongItem){
 const id=t.video_id;
 if(!/^[A-Za-z0-9_-]{11}$/.test(id))return null;
 const art=t.thumbnail||'';
 return {id,title:t.title,artist:t.artists,album:t.album,year:t.year,duration:t.duration,
  art:/^https:\/\/(?:[\w-]+\.)*(?:ytimg\.com|googleusercontent\.com|ggpht\.com)\//.test(art)?art.split('?')[0]:'',explicit:!!t.explicit};
}
export async function phoneLibrary(progress:(s:string)=>void,valid:()=>boolean){
 const records=new Map<string,NonNullable<ReturnType<typeof pack>>>();
 const save=(items:api.SongItem[])=>items.flatMap(t=>{
  const entry=pack(t);if(!entry)return [];
  if(!records.has(entry.id))records.set(entry.id,entry);
  return [entry.id];
 });
 async function collection(id:string){
  if(!valid())throw Error('Account changed');
  const first=await api.getPlaylist(id);
  if(!valid())throw Error('Account changed');
  // An unidentified row is an incomplete crawl, not permission to drop that song.
  if(first.items.some(item=>!pack(item)))throw Error('Unidentified playlist item');
  const ids=save(first.items);
  let next=first.continuation;
  const seen=new Set<string>();
  while(next){
   if(seen.has(next)||seen.size>=1000||!valid())throw Error('Incomplete library');
   seen.add(next);
   const page=await api.getPlaylistMore(next,ids.length);
   if(!valid())throw Error('Account changed');
   if(page.items.some(item=>!pack(item)))throw Error('Unidentified playlist item');
   ids.push(...save(page.items));next=page.continuation;
  }
  return [...new Set(ids)];
 }
 progress('Reading saved songs…');
 const saved=await collection(api.LIBRARY_SONGS_ID);
 progress('Reading likes…');
 const liked=await collection(api.LIKED_MUSIC_ID);
 // Liked Music and the saved-songs browse are independent. Export their union.
 const songs=[...new Set([...liked,...saved])];
 const lists= (await api.getLibrary()).filter(x=>x.kind==='playlist'&&!api.isLocalPlaylist(x.id)&&![api.LIKED_MUSIC_ID,api.LIBRARY_SONGS_ID,api.ON_REPEAT_ID].includes(x.id));
 const playlists:{title:string;ids:string[]}[]=[];
 let skipped=0;
 for(const [i,item] of lists.entries()){
  if(!valid())throw Error();
  progress('Reading playlist '+(i+1)+' of '+lists.length);
  try{playlists.push({title:item.title,ids:await collection(item.id)});}catch{skipped++;}
 }
 progress('Reading history and recommendations…');
 const history=await api.getHistory().then(groups=>groups.flatMap(g=>save(g.items)).slice(0,200)).catch(()=>{skipped++;return [] as string[];});
 const shelves=await api.getHome().then(page=>page.sections.map(s=>({title:s.title,ids:save(s.items.filter(x=>x.kind==='song').map(x=>({video_id:x.id,title:x.title,artists:x.subtitle||'',thumbnail:x.thumbnail,duration:x.duration,explicit:x.explicit})))})).filter(s=>s.ids.length)).catch(()=>{skipped++;return [];});
 if(!valid()||!records.size)throw Error();
 return {v:1,at:Date.now(),songs,liked,playlists,history,shelves,tracks:[...records.values()],skipped};
}
