<script lang="ts">
	// Draws one icon from src/lib/icons/data.ts. Same props as the HugeiconsIcon it stands in for,
	// so no caller changed: `strokeWidth` is accepted and ignored, because every icon is solid.
	import type { SVGAttributes } from 'svelte/elements';
	import type { IconSvgElement } from './index';

	interface Props extends SVGAttributes<SVGSVGElement> {
		icon: IconSvgElement;
		altIcon?: IconSvgElement;
		showAlt?: boolean;
		size?: string | number;
		color?: string;
		strokeWidth?: number;
		absoluteStrokeWidth?: boolean;
		class?: string;
	}

	let {
		icon,
		altIcon,
		showAlt = false,
		size = 24,
		color = 'currentColor',
		strokeWidth: _strokeWidth,
		absoluteStrokeWidth: _absolute,
		class: className = '',
		...rest
	}: Props = $props();

	const esc = (v: string | number) => String(v).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
	const kebab = (k: string) => k.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

	const markup = $derived(
		(showAlt && altIcon ? altIcon : icon)
			.map(([tag, attrs]) => {
				let text = '';
				let a = '';
				for (const [k, v] of Object.entries(attrs)) {
					if (k === 'text') text = esc(v);
					else if (k !== 'key') a += ` ${kebab(k)}="${esc(v)}"`;
				}
				return `<${tag}${a}>${text}</${tag}>`;
			})
			.join('')
	);
</script>

<svg
	xmlns="http://www.w3.org/2000/svg"
	width={size}
	height={size}
	viewBox="0 0 256 256"
	fill="currentColor"
	{color}
	class={className}
	aria-hidden="true"
	{...rest}
>
	{@html markup}
</svg>
