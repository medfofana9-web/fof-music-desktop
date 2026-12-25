<script lang="ts">
	// The player's "Fits African Gold · Add": the best of your playlists for the song playing.
	import { thumb } from '$lib/thumb';
	type Fit = { title: string; thumbnail?: string; why: string; added?: boolean };
	let { fit, more = 0, onadd, onopen, class: cls = '' }: { fit: Fit; more?: number; onadd: () => void; onopen: () => void; class?: string } = $props();
</script>

<div class="fit np-glass flex items-center gap-2.5 rounded-[14px] p-1.5 pr-2 {cls}">
	<button type="button" class="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left active:opacity-70" onclick={onopen}>
		<img src={thumb(fit.thumbnail, 96)} alt="" class="size-[38px] shrink-0 rounded-[8px] object-cover" />
		<span class="min-w-0 flex-1">
			<span class="block truncate text-[14.5px] leading-tight font-semibold tracking-[-0.01em]">Fits {fit.title}</span>
			<span class="mt-px block truncate text-[12.5px] leading-tight text-foreground/60">{fit.why}{more ? ` · ${more} more` : ''}</span>
		</span>
	</button>
	<button type="button" class="h-[30px] shrink-0 cursor-pointer rounded-full px-3.5 text-[13.5px] font-semibold transition-colors active:scale-95 {fit.added ? 'bg-foreground/12 text-foreground/70' : 'bg-foreground text-background'}" onclick={onadd}>{fit.added ? 'Added' : 'Add'}</button>
</div>
