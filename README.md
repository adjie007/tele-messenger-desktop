# Tele Messenger Desktop

![Tele Messenger](branding/tele-messenger-icon.svg)

**Unofficial Telegram client for Windows**, built with [Tauri](https://tauri.app) around
[Telegram Web K](https://github.com/morethanwords/tweb) (`morethanwords/tweb`).

> **This is an unofficial third-party client. It is not affiliated with, endorsed by, or sponsored by Telegram.**
>
> - This app **uses the Telegram API** and is **part of the Telegram ecosystem**.
> - The app is named **Tele Messenger**; the word "Telegram" is not part of the app title.
> - This project uses **its own logo and icon**. The official Telegram logo is not used.
> - "Telegram" and the Telegram logo are trademarks of their respective owner.
> - It talks only to Telegram's servers through the Telegram API; no data is sent anywhere else.

Working:
- Native window, tray icon, single instance, native Windows notifications, strict CSP.
- Closing the window hides it to the tray; the app keeps running in the background and messages/notifications keep arriving. Only **Quit** in the tray menu stops the process.
- Tele Messenger branding and installer assets (own icon, no Telegram logo).
- Private **Vault**: hide chats with a PIN + Windows Hello, auto-lock, anti-screenshot, notification modes, hidden-chat filtering across lists/search/forward/notifications.
- **Hide the "All" tab** toggle.
- Chat export to HTML + media inside a ZIP.
- **Auto-update from GitHub Releases** (signed updates) with "Check for updates" in Settings and an automatic check after sign-in.

Some flows still need testing with a real logged-in account; see the design document for details.

## Telegram API compliance

This project follows the [Telegram API Terms of Service](https://core.telegram.org/api/terms):

- **Own API credentials (2.1):** anyone distributing or publishing a build must use their own `api_id` /
  `api_hash` obtained from <https://my.telegram.org/apps>. The upstream tweb test credentials are only a
  fallback for local testing and must not be used for public distribution.
- **Transparency (2.2):** the app prominently states that it uses the Telegram API and belongs to the
  Telegram ecosystem.
- **Naming (2.3):** the app title is **Tele Messenger** and deliberately does not include the word
  "Telegram"; descriptions refer to an "Unofficial Telegram client" only descriptively.
- **Logo (2.4):** the official Telegram logo is not used anywhere in the app, icons, installer, or repository.
- **Core behaviour (1.3–1.4):** the app is built on the official Telegram Web K client and does not alter
  read receipts, online/last-seen status, typing status, or self-destructing content.
- **Privacy (1.1, 1.5):** hidden-chat/Vault data stays on the device; nothing is sent anywhere except
  Telegram's servers. No data is used for AI training or scraping.
- **Monetization (3):** currently there is no advertising or monetization in the app and no interference
  with Telegram's sponsored messages.

## Build

Requirements: Node 24+, pnpm, Rust (MSVC toolchain), Visual Studio Build Tools, WebView2.

```powershell
pnpm install
pnpm tweb:setup                 # clones morethanwords/tweb at the pinned commit
pnpm --dir tweb install
pnpm tweb:apply                 # copies vault/ modules and applies patches/*.patch
pnpm build:web                  # vite build + merge tweb/public assets into web-dist/
pnpm tauri build --bundles nsis # installer in src-tauri/target/release/bundle/nsis
```

`node scripts/build-icons.mjs` regenerates the branding assets from `branding/*.svg`
(the generated files are committed, so this is only needed after changing the SVGs).
`pnpm tauri build --debug --no-bundle` builds a debug executable quickly.
`pnpm tweb:test` runs the Vault and export-chat tests against the overlaid tweb.

## Releases and auto-update

Pushing a tag `v*` (or running the **release** workflow manually) starts GitHub Actions on
`windows-latest`. Every action is pinned to a full commit SHA. The workflow fetches the pinned tweb
commit, applies the overlay, builds the web client, builds the NSIS installer with updater artifacts,
publishes a GitHub Release with `latest.json`, and uploads the signed update bundles. The running app
checks right after sign-in, every 6 hours, and when its window regains focus; it also has a
"Check for updates" entry at the bottom of Settings showing the app version.

The updater public key lives in `src-tauri/tauri.conf.json`. The private signing key and its
password must be stored only in GitHub Secrets:

- `TAURI_SIGNING_PRIVATE_KEY`
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`
- `TELEGRAM_API_ID`, `TELEGRAM_API_HASH` (required before public distribution; see API compliance above)
- optional Windows Authenticode signing: `WINDOWS_CERTIFICATE` (base64 `.pfx`) and
  `WINDOWS_CERTIFICATE_PASSWORD`

Updates are rejected unless the download matches the configured public key. Without
`WINDOWS_CERTIFICATE`, the installer is unsigned and Windows SmartScreen warns on first install.
Removing that warning requires a trusted code-signing certificate; a self-signed certificate does not
help.

## Credentials

Do not commit `api_hash` or signing keys. Register your own application at
<https://my.telegram.org/apps> and set `TELEGRAM_API_ID` / `TELEGRAM_API_HASH` as GitHub Secrets;
the release workflow writes them into `tweb/.env` at build time.

## Performance notes

Telegram Web K runs in WebView2, so memory usage is mostly WebView2 + the web client. The app
starts WebView2 with reduced background services and a capped V8 heap
(`additionalBrowserArgs` in `tauri.conf.json`) and does not ship source maps. If you need lower
memory, also disable animations/stickers inside tweb's own Settings and keep the window minimized
to tray instead of keeping many chats open.

## License

GPL-3.0-only, as required by the upstream project (see [LICENSE](LICENSE)).
This is a modified version of Telegram Web K by Eduard Kuzmenko; the complete corresponding
source must be made available to anyone who receives the app.
