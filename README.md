# FOF Music

An independent desktop edition of [LiMusic](https://github.com/SimoHypers/limusic/tree/749c036d7f88514144c26ecf492a42c42b7e47a1) with FOF Music's personal library. The default Home, Search, Spotify import, local files, queue, radio, synchronized lyrics, audio effects and Listen Together use the upstream player.

[Mac previews](https://github.com/medfofana9-web/fof-music-desktop/releases) · [FOF Music web](https://medfofana9-web.github.io/cadence/) · [Upstream documentation](https://github.com/SimoHypers/limusic#readme)

## Mac

The preview targets Apple silicon with macOS 15 or newer. The disk image contains **FOF Music Desktop.app** so the classic **Fof Music.app** can remain installed. The build uses an ad-hoc signature and has no Apple notarization. Install updates from this repository. Upstream automatic installation is disabled.

## Personal library

Select **Personal library** in the sidebar to open FOF Music in a separate window. Sign in there with your existing FOF account for songs and playlists. The sidebar in that window also includes audiobooks, podcasts, Quran, Hadith and Sleep. Prayer reminders are under Settings. Available notification features depend on the device. The window requires internet on first use.

The native and personal players keep separate accounts, queues and playback controls. Pause one before using the other. No account tokens are copied from LiMusic, the browser or the classic app. Online services and their availability are controlled by their providers.

## Source and license

FOF Music modifications dated December 12, 2026 include desktop identity and icons, library window, invite links, update handling and Mac packaging. The upstream copyright notices and attribution remain in the repository. This independent fork is distributed under [GPL version 3](LICENSE). See [third-party notices](THIRD-PARTY-NOTICES.md). FOF Music branding is specific to this edition. The separately hosted FOF web service is accessed through a webview.

For the complete build commands see [the Mac workflow](.github/workflows/fof-mac.yml). Use the source archive at the tag matching the release. For frontend checks run `cd ui && pnpm install --frozen-lockfile && pnpm check && pnpm test && pnpm build`.
