# FOF Music desktop comparison

Compared [FOF Music b812688](https://github.com/medfofana9-web/fof-music-desktop/commit/b812688d4795900d7479eb4c2e002bdfebbb6231) with [LiMusic 749c036](https://github.com/SimoHypers/limusic/commit/749c036d7f88514144c26ecf492a42c42b7e47a1) on December 12, 2026.

![Player with sample queue and placeholder artwork](player.png)

## Interface timings

Each column shows milliseconds. Lower values indicate shorter waits. The 90th percentile helps show how the slower runs performed.

| Event | LiMusic median | FOF median | LiMusic p90 | FOF p90 |
|---|---:|---:|---:|---:|
| Home feed and player present | 285.9 | 283.2 | 347.2 | 334.8 |
| Search field present | 33.0 | 33.6 | 34.6 | 38.7 |
| Library import action present | 48.8 | 49.0 | 59.3 | 55.6 |
| Player queue visible | 26.3 | 27.4 | 34.9 | 35.6 |

We ran 64 pairs after a warmup, alternating order. Each run used a fresh Chromium context at 1376 × 864, local production assets with caching disabled, identical sample data and simulated native commands. The harness checked for elements on animation frames. Neither build fetched FOF's personal library in these flows. Search and player had a few slower outliers on FOF. [Raw timings](timings.json) include every measured run.

The main area below the title bar and to the right of the sidebar matched pixel for pixel on Home, Search, Library and the expanded player with these fixtures. Branding, the sidebar, Stats copy and settings differ.

The comparison excludes Mac process startup, media decoding, streaming latency, real sign-in, memory use and native webview performance. A separate device test is needed for those.

## Repeat the comparison

Build both revisions in separate directories with Node 24 and pnpm. From each ui directory run `pnpm install --frozen-lockfile` and `pnpm build`. In a Python environment with Playwright and its Chromium browser installed run the following from the repository root.

```sh
python qa/benchmark.py /path/to/limusic/ui/build /path/to/fof-music-desktop/ui/build
```

The benchmark uses localhost ports 8310 and 8311 and writes measurements.json in the working directory.
