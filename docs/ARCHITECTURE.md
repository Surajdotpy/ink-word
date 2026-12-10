# Architecture

## Overview
```
 React UI (ribbon, dialogs, panes)        src/ui
        |
 TipTap / ProseMirror editor              src/editor      <-- document model: JSON, in points
        |                |
   .docx reader/writer   page layout (decorations)
   src/docx              src/editor/pagination.ts
        |
 src/platform.ts  --  browser: File System Access API or download
                  --  desktop: Tauri commands read_file / write_file / startup_file   src-tauri
```
There is no server and no database. Everything runs on the student's computer.

## Document model
ProseMirror JSON. Extra attributes on paragraphs: `indentLeft`, `firstLine`, `spaceBefore`, `spaceAfter`, `lineSpacing`, `styleName`.
Table cells carry `background` and `noBorder`. Custom nodes: `pageBreak`, `image` (data URL only), `toc` (list of entries).
Page setup (size, margins, header, footer, watermark, colour, border) is separate from the content (`PageSetup` in `src/model.ts`).

## Styles
`STYLES` in `src/model.ts` is the single source for the on-screen CSS, the style gallery and `word/styles.xml`.
Imported styles are matched by name (Heading 1 to 4, Title, Subtitle, Quote, and so on) and otherwise become Normal with their
formatting applied directly.

## Pages
The editor is one continuous flow. `pagination.ts` measures it with spacers hidden, decides where each page ends (keeping a
heading with the lines after it, avoiding a single stranded line, moving whole table rows), and inserts spacer decorations.
Sheets, header, footer, border and watermark are drawn behind the editor in `App.tsx`. Printing uses the same layout with the
grey gap set to zero. A spacer's height is trimmed after layout so every page starts exactly where its sheet does.

A keystroke that leaves its block the same height skips the re-layout (`flowUnchanged`). Anything else, including a new line,
paste, undo or structural edit, measures again.

## .docx
`export.ts` writes WordprocessingML directly (document, styles, numbering, settings, header, footer, media). `import.ts` resolves style
inheritance, numbering definitions, merged cells, hyperlinks, pictures and fields. Anything it cannot represent is recorded in
`lost`, shown in a banner, and triggers a "save a copy?" prompt before overwriting the original.

## Desktop shell
Three Rust commands only. Paths must be absolute and end in `docx`, `html`, `htm` or `txt`. Writes go to a temporary file and are
renamed so a power cut cannot leave half a document. The content security policy blocks all network access.

## Testing layers
1. `tests/docx.test.ts`: file format round trips (jsdom).
2. `scripts/e2e.mjs`: real keys in headless Edge against `dist-portable`.
3. `scripts/long-check.mjs`: scale and typing latency.
4. `scripts/desktop-check.mjs`: the built Tauri app.
Manual: open the output in real Word and LibreOffice when the writer changes.
