# Folder tab icons

Status: approved 2026-12-25. Size: small change.

## Intent
Show an icon on each chat folder tab, as the phone app does, and let the user choose between icon only, icon + name, and name only.

## Goals
- Icon on the horizontal folder tabs and on the left folder sidebar.
- Setting "Folder tabs" in Settings → Chat Folders: Icon only / Icon and name (default) / Name only. Stored on this PC.
- Icon picker on the edit-folder screen, matching the phone's grid.
- The chosen icon is stored in the folder's `emoticon` field on the account, so it syncs with other clients.

## Non-goals and anti-goals
- No PC-only icon storage, no renaming folders to carry an emoji.
- Unread badges, folder order and "Hide the All tab" behave as before.
- No official Telegram logo as app branding.

## Behaviour
- Icon priority: emoji already in the folder title (as the sidebar does today), then `emoticon`, then chat type (contacts, groups, channels, bots, non-contacts), then a folder icon. "All" uses the chats icon.
- Icon only: the folder name is shown on hover and as the accessible label.

## Approaches
1. Account `emoticon` field (chosen): syncs with the phone.
2. Local-only storage: no account writes, but phone icons are lost.
3. Emoji in the folder name: least code, but changes the name and has no picker.

## Left to the builder
Emoticon-to-glyph table (checked against Telegram Desktop's source); glyphs missing from the app's icon font come from Material Design Icons (Apache-2.0).
