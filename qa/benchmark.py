from playwright.sync_api import sync_playwright
from pathlib import Path
import json,statistics,threading,sys
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from functools import partial
class Local(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
 def end_headers(self):
  self.send_header('Cache-Control','no-store')
  super().end_headers()
if len(sys.argv)!=3: raise SystemExit('Expected LiMusic and FOF Music build directories')
sites=sys.argv[1:]
for idx,root in enumerate(sites):
 server=ThreadingHTTPServer(('127.0.0.1',8310+idx),partial(Local,directory=root))
 server.request_queue_size=128
 threading.Thread(target=server.serve_forever,daemon=True).start()
init="""window.calls=[];
 window.__TAURI_INTERNALS__={metadata:{currentWindow:{label:'main'},currentWebview:{label:'main'}},transformCallback:()=>1,unregisterCallback:()=>{},convertFileSrc:u=>u,invoke:async (cmd,args)=>{
 calls.push(cmd);
 if(cmd==='get_home')return {chips:['Podcasts','Workout','Relax','Focus','Party'].map(title=>({title,params:title})),sections:[{title:'Listen again',items:['Burna Boy','Tems','Wizkid','Asake','Rema'].map((title,i)=>({title,id:String(i),kind:'artist'}))}]};
 if(cmd==='take_web_recovery')return null; if(cmd==='get_settings')return {native_chrome:'overlay'};
 if(cmd==='get_playback')return {paused:true,volume:0.7,speed:1,semitones:0,reverb:0,position:27,duration:215,now:{title:'Off Hiatus',artists:'Vado',videoId:'sample',streamClient:'local'}};
 if(cmd==='native_chrome')return 'overlay';
 if(cmd==='plugin:app|version')return '1.6.0-rc.3';
 if(cmd==='get_queue')return {items:[{videoId:'sample',title:'Off Hiatus',artists:'Vado',duration:'3:35'},{videoId:'sample2',title:'Daniella Whine',artists:'Patoranking',duration:'4:06'}],currentIndex:0,sourceName:'My playlist',repeat:'off'};
 if(cmd==='plugin:event|listen')return 1;
 if(cmd==='get_accounts')return [];
 if(cmd==='get_library')return [];
 if(cmd==='get_auth_status')return {loggedIn:false};
 if(cmd==='plugin:window|is_maximized')return false;
 if(cmd==='listening_stats')return {days:[],hours:Array(168).fill(0),secs:0,prevSecs:0,plays:0,newSongs:0,streak:0,bestStreak:0,artists:0,songs:0,topSongs:[],topAlbums:[],topArtists:[]};
 if(cmd==='get_playlist')return {title:'',songs:[],items:[]};
 if(cmd==='get_live_now')return {items:[],sections:[]};
 if(cmd==='get_stats')return {};
 if(cmd==='auto_backup_status')return {};
 return [];
 }};window.__TAURI_EVENT_PLUGIN_INTERNALS__={unregisterListener:()=>{}};
window.marks={};
const sample=()=>{
 if(!marks.ready && document.querySelector('main')?.innerText.includes('Listen again') && document.querySelector('[data-player-art]')) {
   marks.ready=performance.now();
   marks.calls=calls.slice();
   marks.bytes=performance.getEntriesByType('resource').reduce((n,r)=>n+r.encodedBodySize,0);
 }
 if(!marks.ready)requestAnimationFrame(sample);
};requestAnimationFrame(sample);
"""
out=[[],[]]
with sync_playwright() as p:
 b=p.chromium.launch()
 for turn in range(65):
  for idx in ([0,1] if turn%2==0 else [1,0]):
   page=b.new_page(viewport={'width':1376,'height':864},color_scheme='dark')
   page.set_default_timeout(6000)
   page.add_init_script(init)
   page.goto('http://127.0.0.1:'+str(8310+idx)+'/')
   page.wait_for_function("!!marks.ready")
   page.evaluate("document.fonts.ready")
   data=page.evaluate("""async()=> {
    const frame=()=>new Promise(ok=>requestAnimationFrame(ok));
    const test=async(trigger,check)=>{
      await frame();const start=performance.now();trigger.click();
      for(let i=0;i<90;i++){
        await frame();if(check())return performance.now()-start;
      }throw Error('missing view '+trigger.outerHTML.slice(0,100))
    };
    marks.search=await test(document.querySelector('aside a[href="/search"]'),()=>document.querySelector('main #search-form input'));
    marks.library=await test(document.querySelector('aside a[href="/library"]'),()=>document.querySelector('main')?.innerText.includes('Import'));
    marks.player=await test(document.querySelector('[data-player-art]'),()=>document.body.innerText.includes('Daniella Whine'));
    marks.fofRequests=performance.getEntriesByType('resource').filter(r=>r.name.includes('github.io/cadence')).length;
    return marks
   }""")
   assert not data['fofRequests'], 'Unexpected personal library request'
   page.close()
   if turn>0:out[idx].append(data)
  print(turn,flush=True)
  Path('measurements.json').write_text(json.dumps(out))
 for group in out:
  print({k:round(statistics.median([r[k] for r in group]),1) for k in ['ready','search','library','player','bytes','fofRequests']})
