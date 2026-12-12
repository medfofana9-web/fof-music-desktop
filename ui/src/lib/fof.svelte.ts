import {createClient} from '@supabase/supabase-js';
import {invoke} from '@tauri-apps/api/core';
import {songs,type CloudTrack,type Saved} from './fof-library';
import {playback,toast} from './player.svelte';
import * as api from './api';
import {connect,newCode} from './fof-connect.js';

const client=createClient('https://ixfusgtcorctjgzjylaj.supabase.co','sb_publishable_5XiaUirw_wLmm6lk67ltyA_wnBRSNdj',
	{auth:{storageKey:'fof-desktop-session',detectSessionInUrl:false}});
export const library=$state({owner:'',email:'',busy:false,error:'',code:'',online:false,lastSeen:0});
class Items { songs=$state.raw<CloudTrack[]>([]); lists=$state.raw<{id:string;name:string;keys:string[]}[]>([]); }
export const data=new Items();
let revision=0;
async function rows(table:string,user:string){
	const out:Saved[]=[];
	for(;;){
		const r=await client.from(table).select('id,data,deleted').eq('user_id',user).eq('deleted',false).order('id').range(out.length,out.length+499);
		if(r.error)throw r.error;
		if(!r.data?.length)return out;
		out.push(...r.data);
	}
}
export async function refresh(){
	const user=library.owner, gen=++revision;
	if(!user)return;
	library.busy=true; library.error='';
	try{
		const [tracks,lists]=await Promise.all([rows('tracks',user),rows('playlists',user)]);
		if(gen!==revision)return;
		data.songs=songs(tracks,user).sort((a,b)=>a.title.localeCompare(b.title));
		data.lists=lists.filter(x=>Array.isArray(x.data?.tracks)).map(x=>({id:x.id,name:String(x.data.name||'Playlist'),keys:x.data.tracks as string[]}));
	}catch{ if(gen===revision)library.error='Could not refresh. Check your connection and try again.'; }
	finally{if(gen===revision)library.busy=false;}
}
client.auth.onAuthStateChange((_event,session)=>{
	const owner=session?.user.id||'';
	const changed=owner!==library.owner;
	if(changed){
		revision++; disconnect(); library.owner=owner; library.email=session?.user.email||'';
		data.songs=[];data.lists=[];library.busy=!!owner;
		if(!owner&&playback.now?.videoId.startsWith('FOF:')&&!playback.paused)void api.togglePause();
	}
	void invoke('fof_session',{owner,token:session?.access_token||''}).then(()=>{
		if(changed&&owner&&owner===library.owner)void refresh();
	}).catch(()=>{library.error='Could not connect the native player.'; library.busy=false;});
});
export async function login(email:string,password:string){
	library.busy=true;library.error='';
	try{const r=await client.auth.signInWithPassword({email:email.trim(),password}); if(r.error)throw r.error;}
	catch {library.error='Sign-in failed. Check your email, password and connection.';library.busy=false;}
}
export async function logout(){
	const r=await client.auth.signOut({scope:'local'});
	if(r.error)library.error='Could not sign out. Try again.';
}
let pair:Awaited<ReturnType<typeof connect>>|undefined;
let interval:ReturnType<typeof setInterval>|undefined;
export function disconnect(){
	library.code=''; library.online=false; library.lastSeen=0;clearInterval(interval);
	void pair?.close(); pair=undefined;
}
function send(){
	const n=playback.now;
	const prefix='FOF:'+library.owner+':';
	void pair?.send({op:'state',title:n?.title||'',artist:n?.artists||'',paused:playback.paused,time:playback.position,
		duration:playback.duration,track:n?.videoId.startsWith(prefix)?n.videoId.slice(prefix.length):null,
		next:playback.queue.items.slice(playback.queue.currentIndex+1,playback.queue.currentIndex+21).filter(t=>t.video_id.startsWith(prefix)).map(t=>t.video_id.slice(prefix.length))});
}
export async function pairPhone(){
	disconnect();
	const code=newCode();library.code=code;
	const channel=await connect(client,code,async (m:{op:string;track?:string;time?:number;next?:string[]})=>{
		if(library.code!==code)return;
		library.lastSeen=Date.now();
		if(m.op==='next')await api.nextTrack();
		if(m.op==='previous')await api.prevTrack();
		if((m.op==='play'&&playback.paused)||(m.op==='pause'&&!playback.paused))await api.togglePause();
		if(m.op==='seek'&&Number.isFinite(m.time)&&playback.duration>0)await api.seek(Math.min(playback.duration,Math.max(0,Number(m.time))));
		if(m.op==='transfer'){
			const song=data.songs.find(t=>t.key===m.track);
			if(!song)return void pair?.send({op:'missing'});
			const catalog=new Map(data.songs.map(t=>[t.key,t]));
			const upcoming=Array.isArray(m.next)?m.next.slice(0,20).flatMap(id=>catalog.get(id)??[]):[];
			await api.playPlaylist([song,...upcoming],0,undefined,'FOF Connect');
			for(let i=0;i<80;i++){
				await new Promise(r=>setTimeout(r,150));
				if(library.code!==code)return;
				if(playback.now?.videoId===song.video_id&&!playback.paused&&playback.duration>0){
					if(Number.isFinite(m.time))await api.seek(Math.max(0,Math.min(Number(m.time),playback.duration)));
					await pair?.send({op:'received',track:m.track});break;
				}
			}
		}
		send();
	},(ok:boolean)=>{if(library.code===code)library.online=ok;});
	if(library.code!==code){void channel.close();return;}
	pair=channel;
	interval=setInterval(()=>{if(Date.now()-library.lastSeen<30000)send();else if(library.lastSeen)library.lastSeen=0;},2500);
}
export function extras(){void invoke('open_fof_library').catch(()=>toast.error('Could not open FOF extras.'));}
