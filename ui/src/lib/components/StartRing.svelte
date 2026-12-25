<script lang="ts">
	// Over a cover while its song is on its way (starting.svelte.ts).
	let { class: cls = 'size-6' }: { class?: string } = $props();
</script>

<span class="ring absolute inset-0 m-auto rounded-full {cls}" aria-hidden="true"></span>

<style>
	.ring {
		border: 2.5px solid rgb(255 255 255 / 0.28);
		border-top-color: #fff;
		animation: spin 0.8s linear infinite;
	}
	@keyframes spin {
		to {
			transform: rotate(1turn);
		}
	}
</style>
