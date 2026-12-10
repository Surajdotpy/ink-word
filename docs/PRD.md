# Ink Word: Product Requirements (v1)

## Why
Students in low-income schools need to learn word processing, but Microsoft Office licences are
expensive and the computers often have no internet. Ink Word is a free word processor that looks and
behaves like a modern ribbon-style editor, so the skills transfer, and it runs entirely offline.

## Users
- **Student**: types assignments, learns formatting, practises for computer-class exams.
- **Teacher**: installs from a USB stick, opens student files, sets practice lessons.

## Goals
1. Works with no internet, account, server or database, including during installation.
2. Opens and saves real `.docx` files that Word and LibreOffice can read.
3. Familiar layout: title bar, ribbon tabs and groups, white pages on grey, status bar, same shortcuts.
4. Built-in practice lessons that check the student's work.
5. Never silently loses work: crash recovery, unsaved-changes prompt, warning before overwriting a file
   that contains things Ink Word cannot keep.

## Non-goals for v1
Excel/PowerPoint equivalents (separate apps later), cloud, co-authoring, macros, old binary `.doc`.

## v1 features
| Tab | Features |
|---|---|
| File | New, templates, open, recent, save, save as (.docx/.html/.txt), print / save as PDF |
| Home | Clipboard, format painter, font, size, B/I/U/strike, sub/superscript, case, colour, highlight, bullets, numbering, indent, alignment, line and paragraph spacing, styles, find, replace |
| Insert | Page break, table, picture, shapes, link, header/footer, page number, symbol, date, horizontal line |
| Design | Watermark, page colour, page border |
| Layout | Margins, orientation, paper size, indents, spacing |
| References | Table of contents with page numbers, caption |
| Review | Spell check (Windows), word count, read aloud |
| View | Zoom, navigation pane, ruler, focus mode, dark mode |
| Learn | Step-by-step lessons, checked automatically |
| Table (contextual) | Rows, columns, merge, split, shading, borders, delete |

## Later (v2)
Comments, track changes, footnotes, columns, text boxes, WordArt, equations, mail merge, citations,
section breaks, Hindi and other interface languages.

## Legal boundary
Original code only. No Microsoft code, logos, product names as branding, or bundled Microsoft fonts.
`.docx` is an open standard (ECMA-376 / ISO 29500). Icons are Fluent UI System Icons (MIT).
