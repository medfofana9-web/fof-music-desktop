// Every icon the code imports must exist in the Phosphor set (src/lib/icons/data.ts). An upstream
// merge that brings a new HugeIcons name fails here, naming it, so it can be added to
// scripts/icon-map.txt (then: node scripts/gen-icons.mjs) before anything ships.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = join(dirname(fileURLToPath(import.meta.url)), '..');
const have = new Set([...readFileSync(join(src, 'lib/icons/data.ts'), 'utf8').matchAll(/^export const (\w+)/gm)].map((m) => m[1]));
const missing = new Map();
const walk = (d) => {
	for (const f of readdirSync(d)) {
		const p = join(d, f);
		if (statSync(p).isDirectory()) walk(p);
		else if (/\.(svelte|ts|js)$/.test(f)) {
			const s = readFileSync(p, 'utf8');
			for (const m of s.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]@hugeicons\/core-free-icons['"]/g))
				for (const raw of m[1].split(',')) {
					const n = raw.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0];
					if (n && !have.has(n)) missing.set(n, p.slice(src.length + 1));
				}
		}
	}
};
walk(src);
if (missing.size) {
	for (const [n, f] of missing) console.error(`icon ${n} (used in ${f}) is not in scripts/icon-map.txt`);
	process.exit(1);
}
console.log(`ok: ${have.size} icons, every import covered`);
