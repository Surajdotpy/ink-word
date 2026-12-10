# Security

## Reporting a problem
Please do **not** open a public issue for a security problem. Use GitHub's private vulnerability reporting
(the "Report a vulnerability" button on the Security tab), or contact the maintainers privately.
Include what you did, what happened, and a sample file if one is needed. We aim to reply within 7 days.

## What matters most here
Ink Word opens files that other people made, so the main risks are:
- a crafted `.docx` that crashes, hangs or runs code
- the desktop shell reading or writing files it should not
- anything that makes the app contact the internet

## Design that limits the risk
- No network access: the page has a strict content security policy and tests fail if a request is made.
- The Rust shell has three commands. They accept only absolute paths ending in `docx`, `html`, `htm` or `txt`.
- Pictures are embedded as data; links are limited to `http`, `https` and `mailto`; no scripts or macros are read or run.
- The `.docx` importer reads XML only; it never evaluates anything inside the file.
- Saving writes a temporary file and then renames it, so an interrupted save cannot destroy the original.

## Supported versions
Only the latest release receives fixes.
