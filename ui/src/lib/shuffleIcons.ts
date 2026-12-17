import type { IconSvgElement } from '@hugeicons/svelte';
import { ShuffleIcon, SparklesIcon } from '@hugeicons/core-free-icons';

// Dynamic shuffle's two marks, built from the icon set's own shapes (Phosphor Fill, 256-unit box):
// there is no shuffle with a sparkle. The sparkle is SparklesIcon's large four-point star (centred
// at 117,144, reaching 91 units out), filled; the small stars around it are left off.
const STAR = (SparklesIcon[0][1].d as string).split('Z')[0] + 'Z';

/** Scale and move the star to centre (`x`, `y`) at radius `r`, in the 256-unit box. */
const star = (x: number, y: number, r: number): IconSvgElement[number] => [
	'path',
	{ d: STAR, transform: `translate(${x} ${y}) scale(${r / 91}) translate(-117 -144)` }
];

/** Shuffle with a sparkle in its top-left corner. The shuffle is shrunk toward the bottom right so
 *  the two keep a clear gap, which at 16 px would otherwise merge them into one blob. */
export const DynamicShuffleIcon: IconSvgElement = [
	['path', { ...ShuffleIcon[0][1], transform: 'translate(36 36) scale(0.86)' }],
	star(42, 42, 36)
];

/** The same sparkle on its own, filling the box: what a suggested track is marked with. */
export const SuggestedIcon: IconSvgElement = [star(128, 128, 112)];
