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
No fonts are bundled. The page asks for **Calibri** and **Calibri Light** by name and uses them only if the computer already
has them; otherwise it falls back to **Carlito** (metric-compatible, SIL OFL) or the system sans-serif.
Documents saved as `.docx` reference these font names, which is how Word will display them.

## Not affiliated with Microsoft
Ink Word is an independent project. "Microsoft", "Word", "Office", "Excel", "PowerPoint" and "Calibri" belong to their owners.
The project reads and writes the open `.docx` format (ECMA-376 / ISO/IEC 29500) and does not contain Microsoft code.
