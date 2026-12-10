# Third-party software

Ink Word is built on free software. Licences below are those declared by each project; regenerate this list with a licence
checker before each release.

| Project | Used for | Licence |
|---|---|---|
| React, React DOM | User interface | MIT |
| TipTap, ProseMirror | Editor engine | MIT |
| JSZip | Reading and writing `.docx` (a zip file) | MIT or GPL-3.0-or-later (used under MIT) |
| Fluent UI System Icons (`@fluentui/react-icons`) | Ribbon icons | MIT |
| Vite, Vitest, TypeScript | Build and test tools | MIT / Apache-2.0 |
| Tauri and its Rust crates | Desktop shell | MIT or Apache-2.0 |
| NSIS | Windows installer | zlib/libpng |

## Fonts
**Carlito** (`@fontsource/carlito`, SIL Open Font License 1.1, copyright the Carlito Project Authors) is bundled in four styles.
It is drawn to the same measurements as Calibri, so text wraps and pages break in the same places. Calibri itself is not
bundled: the page asks for **Calibri** and **Calibri Light** by name, uses the real fonts if the computer has them, and
otherwise uses Carlito (see `src/fonts.css`). Documents saved as `.docx` still name Calibri, which is how Word will show them.
The font licence allows bundling and redistribution; it may not be sold on its own.

## Not affiliated with Microsoft
Ink Word is an independent project. "Microsoft", "Word", "Office", "Excel", "PowerPoint" and "Calibri" belong to their owners.
The project reads and writes the open `.docx` format (ECMA-376 / ISO/IEC 29500) and does not contain Microsoft code.
