# FOF Music

An independent desktop edition of [LiMusic](https://github.com/SimoHypers/limusic/tree/749c036d7f88514144c26ecf492a42c42b7e47a1) with FOF Music's personal library. The default Home, Search, Spotify import, local files, queue, radio, synchronized lyrics, audio effects and Listen Together use the upstream player.

[Mac previews](https://github.com/medfofana9-web/fof-music-desktop/releases) · [FOF Music web](https://medfofana9-web.github.io/cadence/) · [Upstream documentation](https://github.com/SimoHypers/limusic#readme)

## Mac

The preview targets Apple silicon with macOS 15 or newer. The disk image contains **FOF Music Desktop.app** so the classic **Fof Music.app** can remain installed. The build uses an ad-hoc signature and has no Apple notarization. Install updates from this repository. Upstream automatic installation is disabled.

## Personal library

Select **Personal library** and sign in with your FOF email and password to browse cloud songs and playlists. The native player requests a temporary playback link when loading a personal song. Use **Refresh** after editing your library on the web. Quran, Hadith, prayer and sleep open in a separate web window.

## FOF Connect

Select **Connect iPhone** on the Mac. Open **Home → FOF Connect** on the phone and enter the private code. Anyone with that code can control playback until you disconnect. Keep the Mac awake. Use **Send to Mac** or **Play here** for personal songs found on both devices. Up to 20 upcoming personal songs transfer. Streaming songs support remote controls only.


## Source and license

FOF Music modifications dated December 12, 2026 include desktop identity and icons, library window, invite links, update handling and Mac packaging. The upstream copyright notices and attribution remain in the repository. This independent fork is distributed under [GPL version 3](LICENSE). See [third-party notices](THIRD-PARTY-NOTICES.md). FOF Music branding is specific to this edition. The separately hosted FOF web service is accessed through a webview.

For the complete build commands see [the Mac workflow](.github/workflows/fof-mac.yml). Use the source archive at the tag matching the release. For frontend checks run `cd ui && pnpm install --frozen-lockfile && pnpm check && pnpm test && pnpm build`.

## Personal library and Connect update

The Personal library tab now signs in to the existing FOF account and puts cloud music directly into the desktop playback queue. A stable account and track ID identifies each item. The native player requests a temporary playback URL on demand. Playlists and likes are read from your account when the tab loads or you press Refresh. Local playback statistics and queue changes remain on the Mac.

Choose Connect iPhone and enter the private code on the FOF Music home screen under Connect. The code is specific to this session. Anyone with this code can send playback commands until you disconnect. Track transfer requires access to the same personal song on both devices. The existing Listen Together feature is separate.

The Quran, prayer, Hadith and sleep shortcut opens a separate web window. Its sign-in and audio session remain separate. The app checks GitHub for new Mac previews when update banners are enabled. Installation remains manual.
