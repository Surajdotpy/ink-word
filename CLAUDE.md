# Ink Word: notes for AI assistants

Ink Word is a free, offline word processor for students who cannot afford Microsoft Office. It looks and
behaves like a modern ribbon-style editor, opens and saves real `.docx`, and runs with no internet, account,
server or database. Excel-like and PowerPoint-like apps are planned later as separate projects.

Read [PROGRESS.md](PROGRESS.md) first for what is done and what is next. Scope is in [docs/PRD.md](docs/PRD.md),
design in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), future work in [docs/ROADMAP.md](docs/ROADMAP.md).

## Stack
React 19 + TypeScript + Vite, TipTap/ProseMirror editor, JSZip for `.docx`, Tauri 2 (Rust) desktop shell.
No backend and no database: documents are files. Crash recovery and lesson progress use browser storage.

## Commands
| Command | Does |
|---|---|
| `npm run dev` | Dev server at http://localhost:5199 |
| `npm run check` | Type check + unit tests (run before every commit) |
| `npm run build:portable` | Builds `release/InkWord.html` (one file, the main deliverable) |
| `npm run e2e` | Drives the portable build in headless Edge with real key presses (needs Windows + Edge) |
| `node scripts/long-check.mjs 90` | 100+ page performance and layout test |
| `node scripts/compat-check.mjs [browser.exe]` | Font match, 800x600 to 1366x768 screens, slow CPU (`SLOW=4`), `PROFILE=1` shows where typing time goes |
| `BROWSER=<chrome.exe> npm run e2e` | Run the browser checks in another browser, e.g. Chromium 109 (the oldest supported) |
| `node scripts/desktop-check.mjs <ink-word.exe> <a.docx>` | Tests the built desktop app |
| `npx tauri build` | Windows installer (see "Desktop build" below) |

## Map
- `src/model.ts`: page setup, paragraph styles. **One `STYLES` table** feeds on-screen CSS, the style gallery and `styles.xml`.
- `src/editor/`: `extensions.ts` (schema, shortcuts), `pagination.ts` (page layout), `search.ts`, `images.ts`, `actions.ts`.
- `src/docx/`: `export.ts` and `import.ts`. Own reader/writer so formatting survives a round trip.
- `src/ui/`: `Ribbon.tsx`, `controls.tsx`, `Dialogs.tsx`, `Panes.tsx`, `Backstage.tsx`.
- `src/learn/lessons.ts`: practice lessons; each step has a `done(doc)` check.
- `src/platform.ts`: the only place that knows desktop (Tauri) from browser.
- `src-tauri/`: Rust shell. Only three commands: `read_file`, `write_file`, `startup_file`.

## Rules that must hold
1. **Offline always.** No network requests, CDN fonts or remote images. `scripts/e2e.mjs` fails if any appear.
2. **Round trip.** Every feature that changes the document must export to `.docx` and import back unchanged.
   Add a case to `tests/docx.test.ts`. Things we cannot keep must be added to the `lost` list in `import.ts` so the user is warned.
3. **Never lose work.** Keep crash recovery, the unsaved-changes prompt and the warn-before-overwrite flow working.
4. **No Microsoft assets.** Do not copy Microsoft code, logos, icons or fonts. Calibri is only referenced by name; if the PC
   lacks it, `src/fonts.css` falls back to the bundled Carlito (same measurements, SIL OFL). Icons are Fluent UI System Icons (MIT).
5. **Rust file access stays narrow.** `src-tauri/src/main.rs` allows only absolute paths ending in docx, html, htm or txt.
6. Units in the model are **points**; on screen 1 pt = 96/72 px (`PX`).

## Things that already cost time
- **Pagination is not in the document.** `pagination.ts` measures the flow and inserts spacer decorations. Do not
  change the DOM while `view.composing` (breaks Hindi/IME typing). `flowUnchanged()` skips re-measuring when a
  keystroke leaves its block the same height; keep it, typing was 5x slower without it on 100 pages.
- Extension `options` are copied when configured, so shared mutable state lives in module-level `metrics`.
- Ribbon buttons call `preventDefault` on mouse down so the text selection is not lost. New buttons must do the same.
- Dialogs use native `<dialog>`; only one should be open at a time.
- Tests that use DOM APIs need `// @vitest-environment jsdom` at the top of the file.

## Desktop build (Windows)
- CI and normal machines: install Microsoft C++ Build Tools, then `npx tauri build`.
- Without Visual Studio (what the first installer used): MinGW-w64 on PATH, `rustup toolchain install stable-x86_64-pc-windows-gnu`,
  `RUSTUP_TOOLCHAIN=stable-x86_64-pc-windows-gnu`, `CARGO_BUILD_JOBS=2` (7 GB RAM runs out otherwise).
- **The project path must not contain spaces** (windres fails). Build from a copy such as `E:\dev\inkword-build`.
- Never commit `release/*.exe` (about 290 MB). Ship installers through GitHub Releases.

## Working on this repo from Windows
- Git Bash rewrites arguments that start with `/` (it broke `robocopy /E`). Use PowerShell for Windows tools.
- Very long shell commands fail on Windows. Write a script file and run it.
- A pipe like `cmd | tail` hides the real exit code. Capture `$?` first.
- Test scripts start headless Edge on ports 9333 to 9336. Close leftovers before re-running.

## Style
Small focused functions, comments only for why, plain words in UI text (students are the readers), and keep
every label readable by a screen reader (`aria-label` on icon-only buttons).
