<script lang="ts">
	// Prayer times and reminders (the web app's prayers.js): today's five times with the next one
	// marked, which to be reminded of and how early, method, Asr, and location. Saving schedules the
	// reminders as iPhone notifications through the native side when it is there (fof/native.ts); it
	// says so plainly when it is not.
	import { onMount, onDestroy } from 'svelte';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Location01Icon, Notification01Icon, SunriseIcon } from '@hugeicons/core-free-icons';
	import FofPage from '$lib/components/phone/fof/FofPage.svelte';
	import Section from '$lib/components/phone/fof/Section.svelte';
	import Group from '$lib/components/phone/fof/Group.svelte';
	import Toggle from '$lib/components/phone/fof/Toggle.svelte';
	import Seg from '$lib/components/phone/fof/Seg.svelte';
	import { DEFAULTS, alerts, clock, isIndianapolis, next, preferences, savePreferences, times, type PrayerPrefs } from '$lib/fof/prayers';
	import { clearPrayerAlerts, schedulePrayerAlerts } from '$lib/fof/native';
	import { toast } from '$lib/player.svelte';

	let p = $state<PrayerPrefs>(preferences());
	let now = $state(Date.now());
	let status = $state('');
	let saving = $state(false);
	let timer: ReturnType<typeof setInterval>;
	onMount(() => (timer = setInterval(() => (now = Date.now()), 30000)));
	onDestroy(() => clearInterval(timer));

	const today = $derived(times(now, p));
	const upcoming = $derived(next(p, now));
	const until = $derived.by(() => {
		if (!upcoming?.at) return '';
		const m = Math.max(0, Math.round((upcoming.at - now) / 60000));
		return m >= 60 ? `in ${Math.floor(m / 60)} hr ${m % 60} min` : `in ${m} min`;
	});
	const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
	let method = $state(p.mwl ? 'mwl' : 'isna');
	let asr = $state(p.hanafi ? 'hanafi' : 'standard');
	$effect(() => {
		p.mwl = method === 'mwl';
		p.hanafi = asr === 'hanafi';
	});
	const EARLY: [number, string][] = [[0, 'At prayer time'], [5, '5 min before'], [10, '10 min before'], [15, '15 min before'], [30, '30 min before']];

	function toggle(name: string, on: boolean) {
		p.selected = on ? [...new Set([...p.selected, name])] : p.selected.filter((x) => x !== name);
	}
	function here() {
		if (!navigator.geolocation) return toast.error('Location is not available here.');
		navigator.geolocation.getCurrentPosition(
			(g) => {
				p.lat = Math.round(g.coords.latitude * 1e4) / 1e4;
				p.lon = Math.round(g.coords.longitude * 1e4) / 1e4;
			},
			() => toast.error('Location was not shared. Enter coordinates instead.'),
			{ timeout: 10000, maximumAge: 3600e3 }
		);
	}
	async function saveAll() {
		if (p.enabled && !p.selected.length) return toast.error('Select a prayer or turn reminders off.');
		if (!(Math.abs(p.lat) <= 89 && Math.abs(p.lon) <= 180)) return toast.error('Check the coordinates.');
		if (!savePreferences($state.snapshot(p))) return toast.error('Could not save on this device.');
		saving = true;
		try {
			if (!p.enabled) {
				await clearPrayerAlerts();
				status = 'Reminders off.';
				return;
			}
			const list = alerts(p);
			const r = await schedulePrayerAlerts(list);
			if (r.ok) status = r.value.last ? `Reminders scheduled through ${new Date(r.value.last).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}. Open FOF Music now and then to keep them going.` : 'No upcoming reminders to schedule.';
			else if (r.reason === 'denied') status = 'Allow notifications for FOF Music in iPhone Settings, then save again.';
			else if (r.reason === 'unavailable') status = 'Saved. This build cannot schedule iPhone notifications yet, so no reminders will sound.';
			else status = 'Saved, but the reminders could not be scheduled. Try again.';
		} finally {
			saving = false;
		}
	}
</script>

<FofPage title="Prayer times" subtitle="{isIndianapolis(p) ? 'Indianapolis' : 'Custom location'} · {tz.replace(/_/g, ' ')}" wash="40 60% 35%">
	{#if upcoming?.at}
		<div class="mt-5 rounded-2xl bg-card/70 p-5 ring-1 ring-foreground/[0.06]">
			<p class="text-[12px] font-semibold tracking-[0.12em] text-primary uppercase">Next</p>
			<div class="mt-1 flex items-baseline justify-between">
				<span class="font-heading text-[30px] font-bold">{upcoming.name}</span>
				<span class="font-heading text-[30px] font-bold tabular-nums">{clock(upcoming.at)}</span>
			</div>
			<p class="text-[15px] text-muted-foreground">{until}</p>
		</div>
	{/if}

	<Section title="Today" icon={SunriseIcon} class="mt-8">
		<Group>
			{#each today as t (t.name)}
				{@const isNext = upcoming?.name === t.name && upcoming?.at === t.at}
				{@const past = !!t.at && t.at < now}
				<div class="flex h-[56px] items-center gap-3 px-4">
					<span class="w-20 text-[17px] font-semibold {isNext ? 'text-primary' : past ? 'text-muted-foreground' : ''}">{t.name}</span>
					<span class="flex-1 text-[17px] tabular-nums {past ? 'text-muted-foreground' : ''}">{t.at ? clock(t.at) : 'Unavailable'}</span>
					<Toggle label="Remind me of {t.name}" checked={p.selected.includes(t.name)} onchange={(v) => toggle(t.name, v)} />
				</div>
			{/each}
		</Group>
	</Section>

	<Section title="Reminders" icon={Notification01Icon} class="mt-8">
		<Group footer="Times are calculated on this device. Check them against your mosque’s timetable.">
			<div class="flex h-[56px] items-center px-4">
				<span class="flex-1 text-[16px] font-medium">Remind me on this iPhone</span>
				<Toggle label="Prayer reminders" bind:checked={p.enabled} />
			</div>
			<label class="flex h-[56px] items-center px-4">
				<span class="flex-1 text-[16px] font-medium">Notify me</span>
				<select bind:value={p.early} class="bg-transparent text-right text-[16px] text-muted-foreground outline-none">
					{#each EARLY as [v, l] (v)}<option value={v}>{l}</option>{/each}
				</select>
			</label>
			<div class="space-y-2.5 px-4 py-3.5">
				<span class="text-[14px] font-medium text-muted-foreground">Method</span>
				<Seg options={[['isna', 'ISNA 15°'], ['mwl', 'Muslim World League']]} bind:value={method} />
			</div>
			<div class="space-y-2.5 px-4 py-3.5">
				<span class="text-[14px] font-medium text-muted-foreground">Asr</span>
				<Seg options={[['standard', 'Standard'], ['hanafi', 'Hanafi']]} bind:value={asr} />
			</div>
		</Group>
	</Section>

	<Section title="Location" icon={Location01Icon} class="mt-8">
		<Group footer="West and south are negative. Saved only on this iPhone.">
			<label class="flex h-[52px] items-center px-4">
				<span class="flex-1 text-[16px] font-medium">Latitude</span>
				<input type="number" step="any" min="-89" max="89" bind:value={p.lat} class="w-32 bg-transparent text-right text-[16px] text-muted-foreground tabular-nums outline-none" />
			</label>
			<label class="flex h-[52px] items-center px-4">
				<span class="flex-1 text-[16px] font-medium">Longitude</span>
				<input type="number" step="any" min="-180" max="180" bind:value={p.lon} class="w-32 bg-transparent text-right text-[16px] text-muted-foreground tabular-nums outline-none" />
			</label>
			<div class="flex gap-2 px-4 py-3">
				<button type="button" class="h-10 flex-1 rounded-full bg-foreground/[0.08] text-[15px] font-medium active:opacity-70" onclick={here}>Use my location</button>
				<button type="button" class="h-10 flex-1 rounded-full bg-foreground/[0.08] text-[15px] font-medium active:opacity-70" onclick={() => ((p.lat = DEFAULTS.lat), (p.lon = DEFAULTS.lon))}>Indianapolis</button>
			</div>
		</Group>
	</Section>

	<button type="button" disabled={saving} class="mt-8 h-12 w-full rounded-full bg-primary text-[16px] font-semibold text-primary-foreground active:opacity-85 disabled:opacity-50" onclick={saveAll}>
		{saving ? 'Saving…' : 'Save reminders'}
	</button>
	{#if status}<p role="status" class="mt-3 px-2 text-center text-[14px] leading-snug text-muted-foreground">{status}</p>{/if}
</FofPage>
