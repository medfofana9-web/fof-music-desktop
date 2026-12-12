<script lang="ts">
	// An iOS-sized switch (51×31) for settings rows on the phone.
	let { checked = $bindable(false), label, disabled = false, onchange }: { checked?: boolean; label: string; disabled?: boolean; onchange?: (v: boolean) => void } = $props();
</script>

<button
	type="button"
	role="switch"
	aria-checked={checked}
	aria-label={label}
	{disabled}
	class="relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors duration-200 disabled:opacity-40 {checked ? 'bg-primary' : 'bg-foreground/[0.16]'}"
	onclick={() => {
		checked = !checked;
		onchange?.(checked);
	}}
>
	<span class="absolute top-[2px] left-[2px] size-[27px] rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,.3)] transition-transform duration-200 {checked ? 'translate-x-[20px]' : ''}"></span>
</button>
