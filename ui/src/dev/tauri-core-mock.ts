// DEV ONLY. Never part of a production build: vite.config.ts aliases `@tauri-apps/api/core` to this
// file only when FOF_UI_MOCK=1 (`FOF_UI_MOCK=1 pnpm dev`). It installs a fake Tauri IPC with
// plausibly shaped data so the UI can be rendered in a plain browser for layout screenshots, then
// re-exports the real module, which reads `window.__TAURI_INTERNALS__` at call time.
import { mockInvoke } from './mock-data';

type Callback = (payload: unknown) => void;
type Internals = {
	invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
	transformCallback: (cb: Callback, once?: boolean) => number;
	unregisterCallback: (id: number) => void;
	convertFileSrc: (path: string, protocol?: string) => string;
	metadata: unknown;
	plugins: Record<string, unknown>;
};

const w = window as unknown as {
	__TAURI_INTERNALS__?: Internals;
	__TAURI_EVENT_PLUGIN_INTERNALS__?: unknown;
	__FOF_MOCK_EMIT__?: (event: string, payload: unknown) => void;
};

if (!w.__TAURI_INTERNALS__) {
	const callbacks = new Map<number, Callback>();
	const listeners = new Map<string, number[]>();
	let next = 1;
	w.__TAURI_INTERNALS__ = {
		transformCallback(cb, once) {
			const id = next++;
			callbacks.set(id, (p) => {
				if (once) callbacks.delete(id);
				cb(p);
			});
			return id;
		},
		unregisterCallback: (id) => void callbacks.delete(id),
		convertFileSrc: (path) => path,
		metadata: {
			currentWindow: { label: 'main' },
			currentWebview: { windowLabel: 'main', label: 'main' }
		},
		plugins: {},
		async invoke(cmd, args = {}) {
			if (cmd === 'plugin:event|listen') {
				const ev = String(args.event);
				listeners.set(ev, [...(listeners.get(ev) ?? []), Number(args.handler)]);
				return Number(args.handler);
			}
			if (cmd.startsWith('plugin:')) return null;
			return mockInvoke(cmd, args);
		}
	};
	w.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
	w.__FOF_MOCK_EMIT__ = (event, payload) => {
		for (const id of listeners.get(event) ?? []) callbacks.get(id)?.({ event, id, payload });
	};
}

// An iPhone 14 Pro Max's safe areas and Dynamic Island, so phone screenshots taken in a desktop
// browser are laid out like the device (env(safe-area-inset-*) is always 0 there). See phone.css.
function simulateIphone() {
	const root = document.documentElement;
	const phone = navigator.maxTouchPoints > 0 && Math.min(innerWidth, innerHeight) < 600;
	root.toggleAttribute('data-sim-safe', phone);
	let island = document.getElementById('sim-island');
	if (!phone) return island?.remove();
	const land = innerWidth > innerHeight;
	root.style.setProperty('--sim-top', land ? '0px' : '59px');
	root.style.setProperty('--sim-bottom', land ? '21px' : '34px');
	root.style.setProperty('--sim-left', land ? '59px' : '0px');
	root.style.setProperty('--sim-right', land ? '59px' : '0px');
	if (!island) {
		island = document.createElement('div');
		island.id = 'sim-island';
		document.body.appendChild(island);
	}
	island.style.cssText = land
		? 'position:fixed;left:11px;top:50%;width:37px;height:126px;margin-top:-63px;border-radius:20px;background:#000;z-index:99999;pointer-events:none'
		: 'position:fixed;top:11px;left:50%;width:126px;height:37px;margin-left:-63px;border-radius:20px;background:#000;z-index:99999;pointer-events:none';
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', simulateIphone);
else simulateIphone();
addEventListener('resize', simulateIphone);

// The real module by file path, so this alias does not resolve to itself.
export * from '../../node_modules/@tauri-apps/api/core.js';
