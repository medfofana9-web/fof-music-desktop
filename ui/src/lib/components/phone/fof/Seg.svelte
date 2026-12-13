<script lang="ts">
	// iOS-style segmented control.
	let { options, value = $bindable() }: { options: [string, string][]; value: string } = $props();
</script>

<div class="flex rounded-[10px] bg-foreground/[0.08] p-[3px]" role="tablist">
	{#each options as [k, label] (k)}
		<button
			type="button"
			role="tab"
			aria-selected={value === k}
			class="h-8 flex-1 rounded-[8px] text-[14px] font-semibold transition-colors {value === k
				? 'bg-background text-foreground shadow-[0_1px_3px_rgba(0,0,0,.25)] dark:bg-foreground/[0.16]'
				: 'text-muted-foreground'}"
			onclick={() => (value = k)}>{label}</button
		>
	{/each}
</div>
