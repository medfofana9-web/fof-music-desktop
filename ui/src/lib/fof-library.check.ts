import {songs,choose} from './fof-library.ts';
const one={id:'1',data:{title:'A',artist:'Artist',genre:'Afrobeats',duration:250,liked:true}};
const two={id:'2',data:{genre:'hip hop'}};
const a=songs([one,one,two,{id:'3',data:{category:'Audiobook'}},{...two,id:'4',deleted:true},{...two,id:'../bad'}],'owner');
if(a.length!==3||a[0].video_id!=='FOF:owner:1'||a[0].duration!=='4:10')throw Error('normalization');
for(const [key,id] of [['liked','1'],['afro','1'],['hip','2'],['books','3']]){
	const result=choose(a,key);if(result.length!==1||result[0].key!==id)throw Error(key);
}
