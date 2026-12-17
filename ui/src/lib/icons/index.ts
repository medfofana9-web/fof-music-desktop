// The app's icon set: Phosphor's Fill weight everywhere (see scripts/gen-icons.mjs). Exposed under
// the names the code already uses ('@hugeicons/svelte' is pointed here in vite.config.ts).
export { default as HugeiconsIcon } from './Icon.svelte';

/** One icon: its SVG children as [tag, attributes] in a 256-unit box. A `text` attribute becomes
 *  the element's text. */
export type IconSvgElement = readonly (readonly [string, { readonly [key: string]: string | number }])[];
