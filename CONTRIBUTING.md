# Contributing to Ink Word

Thank you for helping. Ink Word exists so that students without money for Microsoft Office can still learn word processing,
so the most useful contributions are the ones that make it work on old, offline school computers.

## Ways to help
- **Try it on a real school computer** and report what breaks. This is the most valuable thing you can do.
- Report `.docx` files that open wrongly (remove private content first).
- Add or improve a practice lesson, a template, or a translation.
- Pick an item from [docs/ROADMAP.md](docs/ROADMAP.md).

## Setting up
You need Node.js 22 or newer.
```
npm install
npm run dev        # http://localhost:5199
npm run check      # type check and tests; run before every pull request
```
Windows and Microsoft Edge are needed for `npm run e2e`. The desktop installer needs Rust; see the desktop build notes in
[CLAUDE.md](CLAUDE.md) (the project folder path must not contain spaces).

## Rules for changes
1. **Stay offline.** No network calls, remote fonts or remote images. The end-to-end test fails if any appear.
2. **Keep `.docx` working.** A feature that changes the document must save to `.docx` and open again unchanged. Add a case to
   `tests/docx.test.ts`. If something cannot be kept, add it to the `lost` list so the user is warned.
3. **No Microsoft material.** Do not copy Microsoft code, logos, icons, fonts, templates or text. Describe behaviour you
   have observed, not code you have seen. Files you did not write must have a compatible licence (see `THIRD_PARTY.md`).
4. **Plain words.** Students read the interface. Short labels, no jargon, readable by a screen reader.
5. **Small pull requests** with a clear description of what changed and how you tested it.

## Pull request checklist
- [ ] `npm run check` passes
- [ ] If the interface or layout changed: `npm run build:portable` then `npm run e2e` passes
- [ ] If `.docx` reading or writing changed: tested the result in Word or LibreOffice
- [ ] No installers, build output or personal files added

## Using AI assistants
Welcome. Point them at [CLAUDE.md](CLAUDE.md) and [AGENTS.md](AGENTS.md). You are responsible for what you submit: read it, run
it, and make sure it contains nothing copied from Microsoft products.

By contributing you agree that your work is released under the [MIT licence](LICENSE).
