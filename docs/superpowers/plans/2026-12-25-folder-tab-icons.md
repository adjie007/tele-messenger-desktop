# Folder Tab Icons Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show icons on chat folder tabs, with a picker and an Icon only / Icon and name / Name only setting.

**Architecture:** Two new pure modules (icon resolution, display preference) and one glyph component. The tab bar, the left sidebar, the Chat Folders page and the folder editor consume them. The chosen icon is the folder's `emoticon`, which tweb already keeps and sends.

**Tech Stack:** tweb (TypeScript, Solid), Vitest, SVG paths from `@mdi/js` (Apache-2.0).

**Spec:** `docs/superpowers/specs/2026-12-25-folder-tab-icons-design.md`

## Global Constraints

- tweb stays at `e37907d1`. New files go in `vault/src` and `vault/tests`; edits to tweb files end up in `patches/0001-vault.patch` through `pnpm tweb:save`.
- While developing, do not run `pnpm tweb:test` with half-made tweb edits (the apply step fails). Copy `vault/*` into `tweb/src` and run `pnpm --dir tweb exec vitest run <files>`.
- Setting values: `'icon' | 'iconName' | 'name'`, default `'iconName'`, key `vault.folderTabsMode`, stored in localStorage.
- UI copy: "Folder tabs", "Icon only", "Icon and name", "Name only", "Folder icon".
- No commits unless the user asks.

## Review Focus

- `emoticon` with or without U+FE0F (`✈`/`✈️`, `⚽`/`⚽️`): both give the same icon.
- An `emoticon` this app does not know: fall back to the chat-type icon, and do not erase it when the folder is saved.
- Switching mode while the app is open: tabs, sidebar and the active underline update without a reload.
- Narrow window: the "All" / "All Chats" text swap (`changeFiltersAllChatsKey`) must not remove the icon.
- A title that is only one emoji: the tab is never empty in any mode.

---

### Task 1: Icon resolution and glyphs

**Files:**
- Create: `vault/src/lib/vault/folderIcons.ts`, `vault/src/lib/vault/folderIconPaths.ts`, `vault/src/components/vault/folderGlyph.tsx`
- Test: `vault/tests/vault/folderIcons.test.ts`

**Interfaces (Produces):**
- `FOLDER_ICONS: readonly {key: FolderIconKey, emoticon: string}[]`, 30 entries in the phone grid's order: All 💬, Unread ✅, Unmuted 🔔, Bots 🤖, Channels 📢, Groups 👥, Private 👤, Custom 📁, Setup 📋, Cat 🐱, Crown 👑, Favorite ⭐, Flower 🌹, Game 🎮, Home 🏠, Love ❤, Mask 🎭, Party 🍸, Sport ⚽, Study 🎓, Trade 📈, Travel ✈, Work 💼, Airplane 🛫, Book 📕, Light 💡, Like 👌, Money 💰, Note 🎵, Palette 🎨. `FolderIconKey` is the lower-case name.
- `folderIconKey(emoticon?: string): FolderIconKey | undefined`
- `resolveFolderIcon(filter: MyDialogFilter): {icon: {kind: 'custom', docId: DocId} | {kind: 'emoji', emoji: string} | {kind: 'glyph', key: FolderIconKey}, title: TextWithEntities}`
- `FOLDER_ICON_PATHS: Record<FolderIconKey, string>` (24×24 path data)
- `<FolderGlyph icon={FolderIconKey} class?: string />`, filled with `currentColor`, `aria-hidden`.

- [ ] **Step 1: Write the failing tests** (use `@/tests/helpers/dialogFilter`)
  - `every icon has a path`: 30 entries, unique emoticons, non-empty path for each key.
  - `variation selector is ignored`: `folderIconKey('✈️') === folderIconKey('✈') === 'travel'`.
  - `unknown emoticon falls back`: `emoticon: '🦀'` with only `groups` set gives glyph `groups`; `filter.emoticon` stays `'🦀'`.
  - `priority`: title `'🏠 Rumah'` with `emoticon: '💼'` gives emoji `🏠` and title text `Rumah`; custom-emoji title gives `custom`.
  - `type fallback`: contacts or non_contacts → `private`; broadcasts → `channels`; bots → `bots`; two types or none → `custom`; All folder → `all`.
  - `emoji-only title`: title `'🏠'` gives emoji `🏠` and an empty title text.
- [ ] **Step 2: Run** `vitest run src/tests/vault/folderIcons.test.ts`; expect FAIL (module missing).
- [ ] **Step 3: Implement.** Reuse `extractEmojiFromFilterTitle` for the title emoji. Take paths from the `@mdi/js` package, unpacked in the scratchpad, and copy only the 30 strings; keep its license notice at the top of `folderIconPaths.ts`. Airplane is the generic send glyph, not the Telegram logo.
- [ ] **Step 4: Run the tests**; expect PASS.

### Task 2: Display preference

**Files:**
- Create: `vault/src/lib/vault/folderTabsMode.ts`
- Test: `vault/tests/vault/folderTabsMode.test.ts`

**Interfaces (Produces):** `type FolderTabsMode = 'icon' | 'iconName' | 'name'`; `folderTabsMode.get()`, `.set(mode)`, `.addEventListener('change', (mode) => void)`; `useFolderTabsMode(): Accessor<FolderTabsMode>`. Shaped like `hideAllTab.ts`, without the per-account part.

- [ ] **Step 1: Failing tests:** default is `iconName`; a stored unknown value reads as `iconName`; `set('icon')` persists and fires `change` once; setting the same value fires nothing; unavailable localStorage does not throw.
- [ ] **Step 2: Run**; expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run**; expect PASS.

### Task 3: Tabs and sidebar

**Files:**
- Modify: `tweb/src/components/foldersTabs.tsx`, `tweb/src/components/sidebarLeft/foldersSidebarContent/folderItem.tsx` and `index.tsx`, `tweb/src/scss/partials/_leftSidebar.scss`
- Test: `vault/tests/vault/folderTabsIcons.test.tsx`

**Interfaces:** Consumes Tasks 1 and 2.

- [ ] **Step 1: Failing tests,** rendering `FoldersTabs`:
  - `name` mode: no icon, full title including a title emoji.
  - `iconName`: icon plus title without the title emoji; badge present.
  - `icon`: icon and badge, no visible title; the tab has `title` and `aria-label` equal to the folder name.
  - changing mode after render updates the DOM.
- [ ] **Step 2: Run**; expect FAIL.
- [ ] **Step 3: Implement.** The icon is a sibling before `.text-super`, never inside it. Custom and emoji icons use `FolderAnimatedIcon` at size 20. Sidebar: `name` hides the icon, `icon` hides the name. After a mode change, re-position the active tab underline.
- [ ] **Step 4: Run**; expect PASS, and `tsc --noEmit` clean.

### Task 4: Setting and picker

**Files:**
- Create: `vault/src/components/vault/folderIconPicker.tsx`
- Modify: `tweb/src/components/sidebarLeft/tabs/chatFolders.tsx`, `editFolder.tsx`, `tweb/src/lang.ts`
- Test: `vault/tests/vault/folderIconPicker.test.tsx`

**Interfaces (Produces):** `<FolderIconPicker selected={FolderIconKey | undefined} onPick={(emoticon: string | undefined) => void} />`

- [ ] **Step 1: Failing tests:** 30 buttons, each with `aria-label`; the selected one has `aria-pressed="true"`; clicking another calls `onPick` with its emoticon; clicking the selected one calls `onPick(undefined)`.
- [ ] **Step 2: Run**; expect FAIL.
- [ ] **Step 3: Implement.** Picker: a 7-column grid in a "Folder icon" section under the name field. In `editFolder.tsx`, `onPick` sets or deletes `filter.emoticon` and calls `editCheckForChange()`; the grid follows `setFilter`. In `chatFolders.tsx`, add a "Folder tabs" section with three radio rows bound to `folderTabsMode`.
- [ ] **Step 4: Run**; expect PASS.

### Task 5: Translations of this app's own strings (do before the patch task)

Languages: en, id, ms, ar, fa, ru, uk, es, pt-br, fr, de, it, nl, tr, ko.

**Files:** Create `vault/src/lib/vault/lang/<code>.ts` (14 files) and `lang/index.ts`; modify `tweb/src/lib/langPack.ts`, `tweb/src/lang.ts`. Test: `vault/tests/vault/translations.test.ts`.

- [ ] Failing tests: every language has every key this fork added to `lang.ts`/`langSign.ts`; `%s` counts match English; unknown language falls back to English; a region code (`pt-br`, `ms-my`) resolves.
- [ ] Implement; English `ExportChat.*` strings become English, the Indonesian text moves to `id.ts`.
- [ ] Switching language in Settings updates these strings.

### Task 6: Patch and verify

- [ ] **Step 1:** `pnpm tweb:save`, then confirm `git -C tweb apply --check --reverse ../patches/0001-vault.patch` succeeds.
- [ ] **Step 2:** `pnpm tweb:test` and the existing folder tests (`chatFoldersOrder`, `bootSnapshot`); expect PASS.
- [ ] **Step 3:** `pnpm build:web`; expect success.
- [ ] **Step 4:** Add a short "Folder icons" entry to `FEATURES.md`.
- [ ] **Step 5:** Ask the user to check in the app: the three modes, top and left tabs, and that an icon picked here shows on the phone. These need their signed-in account.
