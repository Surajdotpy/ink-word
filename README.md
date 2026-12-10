# Ink Word

A free, open-source word processor for students. It works without internet, looks like a modern ribbon-style editor,
and opens and saves `.docx` files, so schools without money for Microsoft Office can still teach and practise word processing.

> Ink Word is an independent project and is not affiliated with or endorsed by Microsoft.
> Status: version 1.0, first complete build. See [PROGRESS.md](PROGRESS.md) for what works and what is next.

## Use it on a school computer
1. Copy the whole `release` folder (`InkWord.html` and `Start-InkWord.bat`) to the computer or a USB stick.
2. Double-click **Start-InkWord.bat**. Ink Word opens in its own window, like a normal program.

No installing and no internet. It needs Microsoft Edge or Google Chrome (version 109 or newer), which most
school computers already have. If the .bat file is blocked, right-click `InkWord.html` and open it with Edge or Chrome.
Save with **Ctrl+S**. For PDF, press **Ctrl+P** and choose "Save as PDF".

## What it needs
- **Single file:** Microsoft Edge or Google Chrome, version 109 or newer (tested on 109 and the current version). This includes
  Windows 7 and 8 if Chrome 109 is installed there, though that has not been tried on a real PC.
- **Installer:** Windows 10 or 11.
- A screen of 800 x 600 or larger. Tested with a processor up to 4 times slower than a normal PC; beyond that typing lags.
- No fonts needed: a Calibri look-alike (Carlito) is built in.

## Install it like a normal program (optional)
Run `release/InkWord-Setup.exe` (about 290 MB). It installs for the current user, needs no administrator
password and no internet, and adds a Start menu entry. To open a .docx with it, right-click the file, choose "Open with", then "Choose another app". It is not set as the default for .docx files.

## For developers
| Command | Does |
|---|---|
| `npm install` | Gets the libraries (needs internet once) |
| `npm run dev` | Runs the app at http://localhost:5199 |
| `npm run check` | Type check and .docx tests |
| `npm run build:portable` | Makes `release/InkWord.html` |
| `npm run e2e` | Tests that file in Edge with real key presses |
| `npm run tauri build` | Makes the Windows installer |

### Building the Windows installer without Visual Studio
The installer was built with the free MinGW-w64 compiler instead of Microsoft's large C++ Build Tools:

1. Unpack MinGW-w64 (for example winlibs, `x86_64-posix-seh-ucrt`) and put its `bin` folder on PATH.
2. `rustup toolchain install stable-x86_64-pc-windows-gnu`
3. Set `RUSTUP_TOOLCHAIN=stable-x86_64-pc-windows-gnu` and `CARGO_BUILD_JOBS=2`, then run `npx tauri build`.

The project folder must not contain spaces in its path (the resource compiler cannot handle them).
`CARGO_BUILD_JOBS=2` keeps memory use under about 3 GB. Check the result with
`node scripts/desktop-check.mjs <path to ink-word.exe> <any .docx>`.

## Contributing
Help is welcome, especially testing on real school computers. Read [CONTRIBUTING.md](CONTRIBUTING.md). AI assistants:
start with [CLAUDE.md](CLAUDE.md). More: [docs/PRD.md](docs/PRD.md) (scope), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (design),
[docs/ROADMAP.md](docs/ROADMAP.md) (plans), [SECURITY.md](SECURITY.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

## Licence
[MIT](LICENSE). Third-party software and fonts are listed in [THIRD_PARTY.md](THIRD_PARTY.md).
