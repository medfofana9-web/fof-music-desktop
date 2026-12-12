import type { SongItem } from './api';
export type CloudTrack = SongItem & { key:string; genre:string; liked:boolean; plays:number; last:number; category:string };
export type Saved = {id:string;data:Record<string,unknown>;deleted?:boolean};
export function songs(rows:Saved[],owner:string):CloudTrack[]{
	const seen=new Set<string>();
	return rows.flatMap(r=>{
		if (!r.data||r.deleted||seen.has(r.id)||!/^[\w-]{1,160}$/.test(r.id))return [];
		seen.add(r.id);
		const t=r.data, seconds=Math.max(0,Math.floor(Number(t.duration)||0));
		return [{video_id:'FOF:'+owner+':'+r.id,key:r.id,title:String(t.title||'Untitled'),
			artists:String(t.artist||'Unknown artist'),genre:String(t.genre||''),album:String(t.album||''),
			liked:!!t.liked,plays:Number(t.plays)||0,last:Number(t.lastPlayed)||0,category:String(t.category||'Music'),
			duration:seconds?Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'):undefined,explicit:!!t.explicit}];
	});
}
export function choose(rows:CloudTrack[],kind:string,day=Date.now()){
	if(kind==='all')return rows;
	if(kind==='liked')return rows.filter(t=>t.liked);
	if(kind==='books')return rows.filter(t=>/book|lecture|podcast/i.test(t.category));
	const pool=rows.filter(t=>t.category==='Music');
	if(kind==='forgotten')return pool.filter(t=>t.plays&&t.last<day-30*86400000).sort((a,b)=>b.plays-a.plays).slice(0,40);
	const filters:Record<string,RegExp>={afro:/afro|amapiano|highlife/i,hip:/hip.?hop|\br(?:\s*&\s*|n)?b\b|\brap\b|trap|rhythm and blues/i};
	const seed=Math.floor(day/86400000);
	const rank=(t:CloudTrack)=>{
		let n=seed;
		for(const c of t.key)n=Math.imul(n ^ c.charCodeAt(0),16777619);
		return (n>>>0)/4294967296+(t.liked?.32:0)+Math.min(t.plays,10)*.025-(t.last>day-86400000?.5:0);
	};
	return pool.filter(t=>!filters[kind]||filters[kind].test(t.genre)).sort((a,b)=>rank(b)-rank(a)).slice(0,40);
}
