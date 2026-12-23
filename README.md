# Tele Messenger Desktop — an unofficial Telegram client for Windows

![Tele Messenger](branding/tele-messenger-icon.svg)

> **Notice:** Tele Messenger is an **unofficial** app. It is **not affiliated with, endorsed by, or supported by Telegram FZ-LLC**. "Telegram" is a trademark of its respective owner. The app uses the [Telegram API](https://core.telegram.org/api) with its own `api_id` and is subject to Telegram's [API Terms of Service](https://core.telegram.org/api/terms).

Tele Messenger Desktop is a [Tauri](https://tauri.app) app around [Telegram Web K](https://github.com/morethanwords/tweb) (`morethanwords/tweb`, licensed under **GPL-3.0**), pinned at commit `e37907d`. The web client runs in WebView2. All source code, including the changes in this repository, is published here under the GPL-3.0 license.

The Android sibling of this project is [Tele Messenger](https://github.com/adjie007/tele-messenger), a fork of Telegram X.

## Additional features

* **Desktop shell:** native window, tray icon, single instance and native Windows notifications (WinRT toasts) with a strict CSP. Closing the window hides it to the tray; the app keeps running, so messages and notifications keep arriving. Only **Quit** in the tray menu stops the process.
* **Hidden Chats (Vault):** hide selected chats on the device and unlock them with a PIN and/or Windows Hello. Vault data is encrypted and stored only on the device. Nothing changes on Telegram's servers. Hidden chats are filtered out of lists, search, forwarding and notifications. Includes auto-lock, anti-screenshot and notification modes.
* **Hide the "All" tab** with a single setting.
* **Chat export** to HTML with media, packed as a ZIP.
* **Passcode Lock with notifications:** locking covers only the screen, so the connection stays alive and masked notifications ("New message", no sender or text) still appear while locked. Locking returns to the start page, so no chat stays open to read what comes in. Replying from a notification is turned off while locked. See [the caveat below](#passcode-lock-caveat).
* **Low memory while hidden:** when the window goes to the tray, WebView2 is asked to trim its memory. The page keeps running, and the normal level returns when the window is shown.
* **Automatic updates from GitHub Releases** (signed), with a *Check for updates* entry at the bottom of Settings.
* New name and icon (Tele Messenger).

Some flows still need testing on a real logged-in account.

### Passcode Lock caveat

Stock Telegram Web K stops everything while locked. Here the worker keeps running behind the lock screen so that notifications work, and a locked start uses a key remembered on the device.

* The passcode must be entered **once** after installing or updating, so the first copy of the key is written.
* The remembered key is wrapped with Windows **DPAPI** and stored in the app's local storage. While the app runs, the key is also held in memory. Any process running as the same Windows user can read what the DPAPI wrapping allows, so the lock protects against someone at your keyboard, not against malware on your account.
* Turning the passcode off removes the remembered key.

## Download and install

1. Open the [**Releases**](https://github.com/adjie007/tele-messenger-desktop/releases/latest) page and download `Tele.Messenger_<version>_x64-setup.exe`.
2. Run the installer. The installer is **not Authenticode-signed**, so Windows SmartScreen warns on first install. Choose *More info → Run anyway* only if you downloaded it from this repository's Releases page.
3. Sign in with your Telegram account.

Later updates are checked automatically after sign-in, every 6 hours and when the window regains focus. You can also use **Settings → Check for updates**. Updates are installed only if the download matches the update public key in `src-tauri/tauri.conf.json`.

## Telegram API compliance

This project follows the [Telegram API Terms of Service](https://core.telegram.org/api/terms):

* **Own API credentials (2.1):** anyone distributing a build must use their own `api_id` / `api_hash` from <https://my.telegram.org/apps>. The upstream tweb test credentials are only a fallback for local testing and must not be used for public distribution.
* **Transparency (2.2):** the sign-in screens and the release notes state that this is an unofficial app that uses the Telegram API and belongs to the Telegram ecosystem.
* **Naming (2.3):** the app is named **Tele Messenger** and the word "Telegram" is not part of its title. Descriptions use "unofficial Telegram client" only descriptively.
* **Logo (2.4):** the official Telegram logo is not used for the app: icons, sign-in screen and installer carry our own mark.
* **Core behaviour (1.3–1.4):** read receipts, online status, typing status and self-destructing content are not hidden or faked. While the app is locked, marking chats as read waits until you unlock and see them. Chat export leaves out protected content, auto-delete messages and view-once media, and refuses chats that restrict saving.
* **Privacy (1.1, 1.5):** Vault data stays on the device and nothing is sent anywhere except Telegram's servers. No data is used for AI training or scraping.
* **Monetization (3):** there is no advertising or monetization in the app, and Telegram's sponsored messages are not interfered with.

## Releases and auto-update

Every Windows build on GitHub is a release with a new tag. The tag must equal `v` plus the app version, because the workflow takes the release name from `src-tauri/tauri.conf.json`.

1. Increase the version in all three places: `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and the `tele-messenger` entry of `src-tauri/Cargo.lock`.
2. Commit, then create the tag, for example `v0.1.14`.
3. Push `main` and then the tag: `git push` and `git push origin v0.1.14`. The tag push starts [release.yml](.github/workflows/release.yml) on `windows-latest`.

The workflow fetches the pinned tweb commit, applies the overlay, builds the web client, builds the NSIS installer with updater artifacts and publishes a GitHub Release containing the installer, its `.sig` file and `latest.json`. The running app reads `releases/latest/download/latest.json`. Every action in the workflow is pinned to a full commit SHA.

Optional Authenticode signing: when `WINDOWS_CERTIFICATE` is set, `src-tauri/sign-windows.ps1` signs the installer and the app, and a verification step fails the build if a signature is not valid. Without a certificate the installer is unsigned. A self-signed certificate does not remove the SmartScreen warning; that needs a trusted code-signing certificate.

## Credentials

Do not commit `api_hash`, signing keys or `.pfx` files. Register your own application at <https://my.telegram.org/apps> and store these as GitHub Secrets; the release workflow writes them into the build:

* `TELEGRAM_API_ID`, `TELEGRAM_API_HASH` (written into `tweb/.env` at build time)
* `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` (signs the update bundles)
* Optional: `WINDOWS_CERTIFICATE` (base64 `.pfx`) and `WINDOWS_CERTIFICATE_PASSWORD`

## Attribution and license

* Code base: [Telegram Web K](https://github.com/morethanwords/tweb) by Eduard Kuzmenko, GPL-3.0. This is a modified version, and the complete corresponding source must be made available to anyone who receives the app.
* App shell: [Tauri](https://tauri.app) and its plugins.
* Full license: [LICENSE](LICENSE) (GPL-3.0-only).

## Project layout

Our code is an overlay on an untouched tweb checkout:

* `vault/src` and `vault/tests`: new modules and tests, copied into `tweb/src`.
* `patches/0001-vault.patch`: our changes to files that already exist in tweb.
* `src-tauri/`: the Rust shell (window, tray, notifications, updater, DPAPI key wrapping, memory trimming).
* `scripts/`: `setup-tweb.mjs` (fetches tweb at the pinned commit), `tweb-overlay.mjs` (`apply` and `save`), icon and staging scripts.
* `branding/`: own icons; the generated assets are committed.

`tweb/` is not committed. After editing tracked tweb files, run `pnpm tweb:save` to rewrite the patch.

## Build instructions

### Prerequisites

* Windows 10 or 11 with the [WebView2 runtime](https://developer.microsoft.com/microsoft-edge/webview2/)
* [Node.js](https://nodejs.org) 24+ and [pnpm](https://pnpm.io)
* [Rust](https://rustup.rs) with the MSVC toolchain, and Visual Studio Build Tools (C++)
* Git

### Building

```powershell
pnpm install
pnpm tweb:setup                 # clones morethanwords/tweb at the pinned commit
pnpm --dir tweb install
pnpm tweb:apply                 # copies vault/ modules and applies patches/*.patch
pnpm build:web                  # vite build + merge tweb/public assets into web-dist/
pnpm tauri build --bundles nsis # installer in src-tauri/target/release/bundle/nsis
```

* Put your own credentials in `tweb/.env` (`VITE_API_ID`, `VITE_API_HASH`) before building a version you distribute.
* `pnpm tauri build --debug --no-bundle` builds a debug executable quickly.
* `node scripts/build-icons.mjs` regenerates the branding assets from `branding/*.svg`. The generated files are committed, so this is only needed after changing the SVGs.
* `pnpm tweb:test` applies the overlay and runs the Vault and chat-export tests. Other tests run with `pnpm --dir tweb exec vitest run <files>`.

## Performance notes

Telegram Web K runs in WebView2, so memory use is mostly WebView2 plus the web client: several processes (browser, GPU, renderer, utility) rather than one. In one measurement with the window open, a signed-in session used about 550–600 MB in total, and long sessions can grow well past that. The app already starts WebView2 with reduced background services and a capped V8 heap (`additionalBrowserArgs` in `tauri.conf.json`), does not ship source maps, and trims memory while the window is hidden in the tray.

To use less: turn off animated stickers and emoji and reduce auto-download in tweb's own Settings, and keep the window in the tray instead of keeping many chats open.

## License

`Tele Messenger Desktop` is licensed under the terms of the GNU General Public License v3.0. For more information, see the [LICENSE](LICENSE) file. The licenses of third-party components it relies on might differ.

## Contributions

Issues and suggestions are welcome in [Issues](https://github.com/adjie007/tele-messenger-desktop/issues). For general problems with Telegram itself, see the [Telegram FAQ](https://telegram.org/faq) or contact [Telegram Support](https://telegram.org/faq#telegram-support); please do not use this repository for that.
