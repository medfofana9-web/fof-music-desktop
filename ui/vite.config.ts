import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

// FOF_UI_MOCK=1 (dev only): a fake Tauri IPC with sample data, so the UI renders in a plain
// browser for layout screenshots (src/dev/). Never set for `pnpm build` or `tauri build`.
const mock = process.env.FOF_UI_MOCK === '1';

export default defineConfig({
	resolve: mock
		? {
				alias: [
					{
						find: /^@tauri-apps\/api\/core$/,
						replacement: fileURLToPath(new URL('./src/dev/tauri-core-mock.ts', import.meta.url))
					}
				]
			}
		: undefined,
	optimizeDeps: mock ? { exclude: ['@tauri-apps/api', '@tauri-apps/plugin-updater', '@tauri-apps/plugin-process'] } : undefined,
	server: {
		port: 5183,
		strictPort: true
	},
	plugins: [
		{
			name: 'limusic-dev-referrer-policy',
			configureServer(server) {
				server.middlewares.use((_req, res, next) => {
					res.setHeader('Referrer-Policy', 'no-referrer');
					next();
				});
			}
		},
		tailwindcss(),
		sveltekit({
			// Every icon is Phosphor Fill (src/lib/icons). The code still imports the HugeIcons
			// names it was written with, so upstream's files merge untouched; these two lines point
			// those imports at our set (the HugeIcons packages stay listed only so upstream merges cleanly).
			alias: {
				'$lib': 'src/lib',
				'@hugeicons/core-free-icons': 'src/lib/icons/data.ts',
				'@hugeicons/svelte': 'src/lib/icons/index.ts'
			},
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) => filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			// SPA fallback so the dynamic /playlist/[id] route resolves on direct load. context/18.
			adapter: adapter({ fallback: 'index.html' })
		})
	]
});
