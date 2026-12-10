# Progress

Last updated: 2026-12-11. Version 1.0.0 (first complete build).

## Status
| Area | State |
|---|---|
| Editor, ribbon, pages, dark mode, zoom, ruler | Done and tested |
| `.docx` open and save (own reader and writer) | Done. Round trip tested; opened in real Microsoft Word and re-saved copy re-imported |
| Fonts, styles, lists, tables, pictures, shapes, links, header/footer, page numbers, watermark, border, contents | Done |
| Find and replace, word count, read aloud, spell check (browser's own) | Done |
| 7 practice lessons with automatic checking, 6 templates | Done |
| Crash recovery, unsaved prompt, warn before overwriting lossy files | Done |
| Single-file build `release/InkWord.html` + `Start-InkWord.bat` | Done, launcher tested |
| Windows installer (Tauri, offline WebView2) | Built and test-installed/uninstalled on one PC |
| 100+ page performance | Tested: 109 pages, median key-to-screen 47 ms, layout 0.45 s |
| GitHub repository, CI | Public at github.com/Surajdotpy/ink-word (MIT). CI green on GitHub's Windows runner: install, type check, unit tests, 17 browser checks, 109-page test |

## Tests (all passing on 2026-12-11)
- `npm test`: 9 `.docx` round-trip tests.
- `npm run e2e`: 17 browser checks with real key presses (also asserts no network requests and no script errors).
- `scripts/long-check.mjs`: 109-page document, typing latency, save, reopen, print page count, stale-layout check.
- `scripts/desktop-check.mjs`: open-with, Ctrl+S, refusal of non-document files, Hindi file names.

## Not done or not verified
- Never tried on a real school computer or an older Edge. Windows 7 and 8 are not supported (WebView2 needs Windows 10+).
- The installer's offline WebView2 path is untested (the test PC already had it).
- Installer is unsigned, so Windows SmartScreen shows "unknown publisher".
- No desktop shortcut; not registered as the default app for `.docx`.
- Missing Word features: comments, track changes, footnotes, columns, text boxes, WordArt, equations, mail merge,
  section breaks, different first-page headers. The importer lists these in a banner instead of silently dropping them.
- Interface is English only. Spell check depends on the browser/Windows dictionary.
- `.github/workflows/release.yml` has never run.

## Next (suggested order)
1. Push a tag (`v1.0.0`) to run the release workflow and publish the installer; check it builds with Microsoft's compiler on GitHub.
2. Try on 2 or 3 real school computers (Windows 10, older Edge) and fix what breaks.
3. Code-sign the installer or document the SmartScreen steps for teachers.
4. Footnotes, columns and different first-page header (most requested Word features in school work).
5. Hindi interface and more lessons; see [docs/ROADMAP.md](docs/ROADMAP.md).

## Decisions log
| Date | Decision | Why |
|---|---|---|
| 2026-12-10 | No Express or PostgreSQL | Documents are files. A server and database would make each school PC harder to install and slower |
| 2026-12-10 | Tauri, not Electron | Much smaller and lighter on old PCs |
| 2026-12-10 | Own `.docx` reader/writer | General converters drop fonts, sizes, colours and list levels |
| 2026-12-10 | One-file HTML as the main deliverable | Works from a USB stick with nothing to install |
| 2026-12-10 | MinGW build instead of Visual Studio | Visual Studio Build Tools were several GB; C: had under 5 GB free |
| 2026-12-11 | Skip full re-layout when a keystroke keeps its block the same height | Cut 95th-percentile typing delay from 434 ms to 69 ms on long documents |
| 2026-12-11 | MIT licence | Maximum reuse by schools and other projects. Change before the first public release if you prefer copyleft |

## How to resume
`npm install`, `npm run check`, `npm run dev`. Then pick the first item under "Next".
