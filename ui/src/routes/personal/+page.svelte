<script lang="ts">
	import { platform } from '$lib/platform.svelte';
	import PhonePersonal from '$lib/components/phone/PhonePersonal.svelte';
	import { library as lib, data, login,logout,refresh,pairPhone,disconnect,extras,phone,syncPhone,stopPhone } from '$lib/fof.svelte';
	import { choose } from '$lib/fof-library';
	import { playPlaylist,playNext,addToQueue } from '$lib/api';
	import { playback,toast } from '$lib/player.svelte';
	let email=$state(''),password=$state(''),query=$state(''),filter=$state('all'),limit=$state(80);
	const tabs=[['all','Songs'],['liked','Liked'],['daily','Made for you'],['afro','Afrobeats'],['hip','Hip-Hop & R&B'],['forgotten','Rediscover'],['books','Spoken word']];
	const selected=$derived.by(()=>{
		const list=data.lists.find(l=>'list-'+l.id===filter);
		if(!list)return choose(data.songs,filter);
		const byId=new Map(data.songs.map(s=>[s.key,s]));
		return list.keys.flatMap(k=>byId.get(k)??[]);
	});
	const matches=$derived(selected.filter(t=>[t.title,t.artists,t.album].join(' ').toLowerCase().includes(query.trim().toLowerCase())));
	function play(i:number,shuffle=false){
		if(matches.length)void playPlaylist(matches,i,undefined,'Personal library',shuffle).catch(()=>toast.error('Playback could not start.'));
	}
</script>
{#if platform.isPhone}
<!-- iPhone: the same library in the main app's design (PhonePersonal). -->
<PhonePersonal />
{:else}
<div class="mx-auto max-w-6xl space-y-5 p-6 lg:p-9">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<div><p class="text-xs font-bold tracking-widest text-primary">FOF MUSIC</p><h1 class="font-heading text-3xl font-bold">Personal library</h1></div>
	</div>
	<!-- FOF's own sections, in the app (they used to open the old web app in a separate window). -->
	<div class="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
		{#each [['Quran','/fof/quran','150 35% 30%'],['Hadith','/fof/hadith','185 40% 30%'],['Lectures','/fof/lectures','35 50% 30%'],['Prayer times','/fof/prayers','45 55% 32%'],['Podcasts','/fof/podcasts','300 35% 32%'],['Audiobooks','/fof/books','10 45% 32%'],['Sleep','/fof/sleep','225 40% 30%']] as [label, href, hue] (href)}
			<a {href} class="flex h-20 items-end rounded-xl p-3 text-sm font-semibold transition-transform hover:scale-[1.02]" style="background:linear-gradient(150deg,hsl({hue} / .55),hsl({hue} / .2))">{label}</a>
		{/each}
	</div>
	<button class="text-xs text-muted-foreground underline-offset-2 hover:underline" onclick={extras}>Open the classic FOF window ↗</button>
	{#if lib.error}<p role="alert" class="text-sm text-primary">{lib.error}</p>{/if}
	{#if !lib.owner}
		<form class="mx-auto mt-12 max-w-sm space-y-4 rounded-2xl border bg-card p-6" onsubmit={async e=>{e.preventDefault();await login(email,password);password='';}}>
			<h2 class="text-xl font-semibold">Sign in to FOF Music</h2>
			<p class="text-sm text-muted-foreground">Use your FOF account to play your songs and playlists in the same queue as streaming music.</p>
			<input type="email" required autocomplete="email" aria-label="Email" placeholder="Email" bind:value={email}/>
			<input type="password" required autocomplete="current-password" aria-label="Password" placeholder="Password" bind:value={password}/>
			<button class="pill main" disabled={lib.busy}>{lib.busy?'Connecting…':'Sign in'}</button>
		</form>
	{:else}
		<div class="flex flex-wrap items-center gap-2 text-sm">
			<span class="mr-auto text-muted-foreground">{lib.email}</span>
			<button class="pill" onclick={lib.code?disconnect:pairPhone}>{lib.code?'Disconnect':'Connect iPhone'}</button>
			<button class="pill" onclick={refresh} disabled={lib.busy}>{lib.busy?'Loading…':'Refresh'}</button>
			<button class="pill" onclick={logout}>Sign out</button>
		</div>
        <section class="space-y-2 rounded-xl border bg-card p-4 text-sm">
          <h2 class="font-semibold">YouTube Music on iPhone</h2>
          <p class="text-muted-foreground">Copy saved songs, likes, playlists, recent history and recommendations to this FOF account. Refreshes every 30 minutes while the Mac app is running. Your Google sign-in stays here.</p>
          <button class="pill main" disabled={phone.busy} onclick={()=>syncPhone()}>Sync to phone</button>
          {#if phone.auto || phone.status.includes('remove cloud')}<button class="pill" disabled={phone.busy} onclick={()=>stopPhone()}>Stop and remove cloud copy</button>{/if}
          <p role="status">{phone.status}</p>
        </section>
		{#if lib.code}
			<section class="rounded-xl border bg-card p-5">
				<h2 class="font-semibold">{lib.lastSeen?'Phone connected':lib.online?'Pair a phone':'Connecting…'}</h2>
				{#if !lib.lastSeen}<p class="text-sm text-muted-foreground">On your phone open FOF Connect and enter this private control code.</p>
				<p class="mt-2 font-mono text-xl tracking-widest">{lib.code.match(/.{4}/g)?.join(' ')}</p>{/if}
			</section>
		{/if}
		<div class="flex flex-wrap gap-2">
			{#each tabs as tab}<button class="pill" class:main={filter===tab[0]} onclick={()=>{filter=tab[0];limit=80;}}>{tab[1]}</button>{/each}
			{#if data.lists.length}<select aria-label="Playlists" class="pill bg-card" value={filter.startsWith('list-')?filter:'all'} onchange={e=>{filter=e.currentTarget.value;limit=80;}}>
				<option value="all">Playlists</option>
				{#each data.lists as l}<option value={'list-'+l.id}>{l.name}</option>{/each}
			</select>{/if}
		</div>
		<div class="flex items-center gap-3">
			<input type="search" placeholder="Search your music" aria-label="Search your music" bind:value={query}/>
			<button class="pill main" disabled={!matches.length} onclick={()=>play(0)}>Play</button>
			<button class="pill" disabled={!matches.length} onclick={()=>play(0,true)}>Shuffle</button>
		</div>
		<p class="text-xs text-muted-foreground">{matches.length} tracks</p>
		<div>{#each matches.slice(0,limit) as t,i}
			<div class="flex items-center gap-3 rounded-xl px-3 py-2 hover:bg-muted/60" class:text-primary={playback.now?.videoId===t.video_id}>
				<button class="flex min-w-0 flex-1 items-center gap-3 text-left" onclick={()=>play(i)}>
					<span class="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-sm font-bold text-primary">{t.artists.slice(0,2).toUpperCase()}</span>
					<span class="min-w-0"><strong class="block truncate text-sm">{t.title}</strong><span class="block truncate text-xs text-muted-foreground">{t.artists} · {t.album||t.category}</span></span>
				</button>
				<small>{t.duration||''}</small>
				<button class="pill" onclick={()=>playNext([t],'Personal library')}>Play next</button>
				<button class="pill" onclick={()=>addToQueue([t],'Personal library')}>+ Queue</button>
			</div>
		{/each}</div>
		{#if matches.length>limit}<button class="pill" onclick={()=>limit+=80}>Show more</button>{/if}
	{/if}
</div>
{/if}
<style>
	.pill{border:1px solid var(--border);border-radius:999px;padding:7px 13px;font-size:13px;white-space:nowrap;cursor:pointer}
	.pill:hover{border-color:var(--primary)}.main{background:var(--primary);color:var(--primary-foreground)}
	input{width:100%;min-width:0;border:1px solid var(--border);padding:10px 14px;border-radius:13px}
	button:disabled{opacity:.5}
</style>
