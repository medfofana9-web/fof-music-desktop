// Run with FOF_UI_MOCK=1 pnpm dev. Synthetic metadata only; block all external requests.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const base=process.env.BASE_URL||'http://127.0.0.1:5183';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
try {
 for(const phone of [true,false]){
  const context=await browser.newContext({viewport:phone?{width:393,height:852}:{width:1280,height:820},isMobile:phone,hasTouch:phone,colorScheme:'dark'});
  if(phone)await context.addInitScript(()=>{window.__FOF_PLATFORM__='ios'});
  await context.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
  const page=await context.newPage(), errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>!!window.__TAURI_INTERNALS__&&!!document.querySelector('[data-app-main]'),{timeout:60000});
  await page.evaluate(()=>{
   const ipc=window.__TAURI_INTERNALS__, original=ipc.invoke.bind(ipc);
   const row=(id,title,artists='Nova Reyes')=>({video_id:id,title,artists,duration:'3:00',rating:'indifferent'});
   const sun=row('sun-fixture','Sun-Dial');
   let broken=true;
   window.__libraryCalls=[];
   ipc.invoke=async(cmd,args={})=>{
    window.__libraryCalls.push({cmd,args});
    if(cmd==='get_library')return [{kind:'playlist',id:'VLLM',title:'Likes'},{kind:'playlist',id:'VLPLfixture',title:'Mix'},{kind:'playlist',id:'VLPLbroken',title:'Retry'}];
    if(cmd==='local_playlists')return [];
    if(cmd==='get_playlist'){
     if(args.id==='VLLM')return {items:[row('liked-fixture','Liked track')]};
     if(args.id==='FEmusic_liked_videos')return {items:[row('saved-fixture','Saved track')]};
     if(args.id==='VLPLfixture')return {items:[row('first-fixture','First playlist track')],continuation:'fixture-page-2'};
     if(args.id==='VLPLbroken'){if(broken){broken=false;throw Error('temporary error')}return {items:[sun,row('retry-fixture','Retry track')]};}
    }
    if(cmd==='get_playlist_more'&&args.token==='fixture-page-2'){await new Promise(r=>setTimeout(r,900));return {items:[sun,sun]};}
    if(cmd==='get_local_library')return {folders:[],albums:[],artists:[],songs:[row('LOCAL:local-fixture','Local song')],removed:[]};
    if(cmd==='yt_offline_state')return {tracks:[{videoId:'download-fixture',title:'Downloaded track',artists:'Nova Reyes',status:'done',duration:'3:00',bytes:10,art:'',thumbnail:'',manual:true,error:''}],collections:[],prefs:{keepLibrary:false,wifiOnly:true,capBytes:0},active:[],waiting:'',bytes:10};
    if(cmd==='fof_offline_list')return {items:[],bytes:0,legacyBytes:0};
    if(cmd==='play_playlist')return null;
    return original(cmd,args);
   };
  });
  // Use client-side navigation to preserve the mock IPC. On Mac and phone the Library navigation exists.
  // The nav link is more reliable across layouts than internal SvelteKit imports.
  if(!page.url().includes('/library')) {
    const link=page.locator('a[href="/library"]').first();
    if(await link.count())await link.click();else await page.getByRole('button',{name:'Library',exact:true}).first().click();
  }
  const input=page.getByRole('textbox',{name:/search your songs/i});
  if(!(await input.count())){
   if(phone)await page.getByRole('button',{name:/^Songs/}).first().click();
   else await page.getByRole('tab',{name:'Songs',exact:true}).click();
  }
  await input.waitFor({timeout:60000});
  await input.fill('sundial');
  await page.getByText('Sun-Dial',{exact:true}).first().waitFor({timeout:60000});
  await page.getByText(/1 matching/).first().waitFor();
  assert.equal(await page.getByText('Sun-Dial',{exact:true}).count(),1);
  await page.getByText(/Some playlists could not be checked/).waitFor();
  await page.getByRole('button',{name:'Try again',exact:true}).click();
  await page.waitForFunction(()=>document.body.textContent.includes('1 matching')&&!document.body.textContent.includes('Checking playlists…')&&!document.body.textContent.includes('Some playlists could not be checked'));
  await input.fill('retry track');
  await page.getByText('Retry track',{exact:true}).waitFor();
  await input.fill('downloaded track');
  await page.getByText('Downloaded track',{exact:true}).waitFor();
  await input.fill('sundial');
  await page.getByText('Sun-Dial',{exact:true}).waitFor();
  if(phone){
   // Tap the playlist-only search result itself, not just Shuffle. The mock verifies the
   // selected identity and queue offset without fetching or playing any external audio.
   await page.getByRole('button',{name:'Play Sun-Dial',exact:true}).tap();
   const selected=await page.evaluate(()=>window.__libraryCalls.filter(c=>c.cmd==='play_playlist').at(-1));
   assert.ok(selected,'tapping a playlist-only result must request playback');
   assert.equal(selected.args.items[selected.args.start].video_id,'sun-fixture');
   assert.equal(selected.args.shuffle,false);
   assert.equal(selected.args.continuation??null,null);
  }
  await page.getByRole('button',{name:'Shuffle',exact:true}).first().click();
  const queue=await page.evaluate(()=>window.__libraryCalls.filter(c=>c.cmd==='play_playlist').at(-1));
  assert.ok(queue.args.items.some(s=>s.video_id==='sun-fixture'));
  assert.equal(queue.args.items.filter(s=>s.video_id==='sun-fixture').length,1);
  assert.equal(queue.args.continuation??null,null);
  if(phone){
   await page.evaluate(()=>window.__FOF_MOCK_EMIT__('now-playing',{videoId:'now-fixture',title:'Current',artists:'Nova Reyes',streamClient:'WEB_REMIX'}));
   await page.locator('[data-phone-mini] .marquee').click();
   await page.getByRole('button',{name:'Artist songs in your library',exact:true}).click();
   await page.getByText('Sun-Dial',{exact:true}).last().waitFor();
   await page.getByRole('button',{name:'On this iPhone',exact:true}).click();
   await page.getByText('On this iPhone · 2 songs',{exact:true}).waitFor();
   await page.getByRole('button',{name:'Your library',exact:true}).click();
   await page.getByText(/Your library · 7 songs/).waitFor();
  }
  assert.deepEqual(errors,[]);
  console.log('PASS',phone?'iPhone layout':'Mac layout','playlist-only search, pagination, dedupe, failure/retry, download and shuffle queue'+(phone?', artist library/device filter':''));
  await context.close();
 }
}finally{await browser.close()}
