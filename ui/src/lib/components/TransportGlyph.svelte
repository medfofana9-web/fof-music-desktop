<script lang="ts">
	// Solid transport marks, drawn the way iOS and macOS draw them: rounded, filled, no outline.
	// One set for the full player, the mini player, the Mac player bar and the Play buttons on lists,
	// so every play and pause in the app is the same shape.
	let { kind, class: cls = '' }: { kind: 'play' | 'pause' | 'prev' | 'next'; class?: string } = $props();
</script>

<svg viewBox="0 0 48 48" class={cls} aria-hidden="true" fill="currentColor">
	{#if kind === 'play'}
		<path d="M14 9.6c0-1.9 2-3 3.6-2l23.3 14.4c1.5.9 1.5 3.1 0 4L17.6 40.4c-1.6 1-3.6-.1-3.6-2V9.6z" />
	{:else if kind === 'pause'}
		<rect x="12" y="8.5" width="8.5" height="31" rx="2.4" /><rect x="27.5" y="8.5" width="8.5" height="31" rx="2.4" />
	{:else if kind === 'next'}
		<path d="M4 13.3c0-1.6 1.8-2.6 3.2-1.7L22 21.3c1.2.8 1.2 2.6 0 3.4L7.2 34.4C5.8 35.3 4 34.3 4 32.7V13.3z" /><path d="M24 13.3c0-1.6 1.8-2.6 3.2-1.7L42 21.3c1.2.8 1.2 2.6 0 3.4L27.2 34.4c-1.4.9-3.2-.1-3.2-1.7V13.3z" />
	{:else}
		<path d="M44 13.3c0-1.6-1.8-2.6-3.2-1.7L26 21.3c-1.2.8-1.2 2.6 0 3.4l14.8 9.7c1.4.9 3.2-.1 3.2-1.7V13.3z" /><path d="M24 13.3c0-1.6-1.8-2.6-3.2-1.7L6 21.3c-1.2.8-1.2 2.6 0 3.4l14.8 9.7c1.4.9 3.2-.1 3.2-1.7V13.3z" />
	{/if}
</svg>
