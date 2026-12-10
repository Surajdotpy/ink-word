# Ink Word: Tech Stack and Plan

## Stack
| Part | Choice | Why |
|---|---|---|
| Desktop shell | Tauri 2 (Rust) | Small and light on RAM compared with Electron |
| UI | React + TypeScript + Vite | Familiar, easy to extend |
| Editing engine | TipTap / ProseMirror (MIT) | Structured document model, undo, tables |
| .docx | Own reader and writer on JSZip | Same formatting model both ways; general converters drop fonts, sizes and colours |
| Backend | None (a few Rust file commands) | Everything is local |
| Database | None | Documents are files. Recovery and progress use the app's local storage |

**Considered and rejected:** Express + PostgreSQL (a server to install and maintain on every PC, no
benefit for files); Electron (heavier); bundling LibreOffice (hundreds of MB, different interface).

## Structure
- `src/editor`: document schema, styles, page layout
- `src/docx`: reading and writing .docx
- `src/ui`: ribbon, dialogs, side panes, File screen
- `src/learn`: lessons and their checks
- `src/platform.ts`: the only code that knows desktop from browser
- `src-tauri`: desktop window, file access, installer

## Delivery
1. `npm run tauri build`: Windows installer with the WebView2 runtime included, for offline PCs.
2. `npm run build:portable`: one HTML file that opens in Edge or Chrome.

## Order of work
Schema and styles, page layout, .docx round trip with tests, ribbon and dialogs, lessons, desktop
shell, check in the running app and in print, package.
