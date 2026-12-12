<script lang="ts">
	// Choose who recites. Featured first (the web app's list, Imam Feysal and the Quran in English
	// at the top), then everyone mp3quran.net has, searchable.
	import { onMount } from 'svelte';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Search01Icon, Tick02Icon } from '@hugeicons/core-free-icons';
	import FofPage from '$lib/components/phone/fof/FofPage.svelte';
	import { Q, loadQuran, chooseReciter } from '$lib/fof/quran-state.svelte';
	import { FALLBACK_RECITER, type Reciter } from '$lib/fof/quran';
	import { goBack } from '$lib/components/phone/phone.svelte';

	const FEATURED = ['Imam Feysal', 'Sean Barrett', 'Alafasy', 'Yasser Al-Dosari', 'Islam Sobhi', 'Abdul Basit', 'Nasser Alqatami', 'Maher Al-Muaiqly', 'Saad Al-Ghamdi', 'Ahmed Al-Ajmi'];
	let q = $state('');
	onMount(() => void loadQuran());
	const all = $derived(Q.recs ?? [FALLBACK_RECITER]);
	const featured = $derived(
		FEATURED.map((f) => all.find((r) => r.name.toLowerCase().includes(f.toLowerCase()))).filter((r, i, a): r is Reciter => !!r && a.indexOf(r) === i)
	);
	const rest = $derived.by(() => {
		const s = q.trim().toLowerCase();
		return all.filter((r) => (s ? `${r.name} ${r.style}`.toLowerCase().includes(s) : !featured.includes(r)));
	});
	const detail = (r: Reciter) =>
		[r.style, r.kind === 'verse' ? 'Verse by verse' : r.surahs ? `${r.surahs.split(',').length} surahs` : '', r.follows ? 'Follows along' : ''].filter(Boolean).join(' · ');
	function pick(r: Reciter) {
		chooseReciter(r.id);
		goBack();
	}
</script>

{#snippet row(r: Reciter)}
	<button type="button" data-tap class="flex min-h-[58px] w-full items-center gap-3 rounded-xl px-2 py-2 text-left active:bg-foreground/[0.06]" onclick={() => pick(r)}>
		<span class="min-w-0 flex-1">
			<span class="block truncate text-[16px] font-medium {Q.reciter === r.id ? 'text-primary' : ''}">{r.name}</span>
			<span class="block truncate text-[14px] text-muted-foreground">{detail(r)}</span>
		</span>
		{#if Q.reciter === r.id}<HugeiconsIcon icon={Tick02Icon} class="size-5 text-primary" />{/if}
	</button>
{/snippet}

<FofPage title="Reciters" wash="150 45% 30%">
	<label class="mt-4 flex h-11 items-center gap-2 rounded-xl bg-foreground/[0.07] px-3">
		<HugeiconsIcon icon={Search01Icon} class="size-[18px] text-muted-foreground" />
		<input bind:value={q} type="search" placeholder="Search {all.length} reciters" class="h-full min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-muted-foreground" />
	</label>
	{#if !q}
		<h2 class="mt-7 mb-1 px-1 text-[13px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">Featured</h2>
		<div class="-mx-2">{#each featured as r (r.id)}{@render row(r)}{/each}</div>
		<h2 class="mt-7 mb-1 px-1 text-[13px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">Everyone</h2>
	{/if}
	<div class="-mx-2 {q ? 'mt-3' : ''}">
		{#each rest.slice(0, 400) as r (r.id)}{@render row(r)}{/each}
	</div>
</FofPage>
