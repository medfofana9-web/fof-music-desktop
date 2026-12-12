<script module lang="ts">
	export const RIND = 'M20 153H180V162H20Z';
	export const NOTE = 'M8 62H59V77H25V91H53V106H25V133H8Z M96 60A33 37 0 1 1 95.99 60Z M96 77A16 20 0 1 0 96.01 77Z M141 62H192V77H158V91H186V106H158V133H141Z';
</script>

<script lang="ts">
	let { class: className = '' }: { class?: string } = $props();
</script>
<svg viewBox="0 0 200 200" fill="currentColor" aria-hidden="true" class={className}>
	<path d={NOTE} fill-rule="evenodd" />
	<path d={RIND} />
</svg>
