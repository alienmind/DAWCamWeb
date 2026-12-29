# Contributing

Bug reports, ideas and pull requests are welcome. For a larger change, open an issue first, so we can agree on it before you spend time on it.
Something that should not be public yet, such as a security problem: use "Report a vulnerability" on the Security tab.

## Build and test

You need Node 24 and Git. [README.md](README.md) has the commands. Before a pull request: `npm run build`, `npm test`, and `npm run test:browser` if you have Chrome.

`doc/PLAN.md` lists what is open and is a good place to look for something to do.

## Rules for code

- **A plugin lives in `modules/<name>` only**, with its tests in `tests/<name>.*` and its document in `doc/<name>.md`. `core/` and `host/` know no
  plugin by name. What two plugins need goes in `core/`.
- **In a repo made from the scaffold, leave the shared files as they are** (`core/`, `host/`, `scripts/`, `modules/helloworld`, the shared tests and
  documents). Change them in [WebDawPlugin](https://github.com/alienmind/WebDawPlugin), so every plugin gets it.
- **`process()` never allocates, locks or waits.** It runs on the audio thread. In our host `idle()` and `message()` do too: keep them short.
- **Never reuse or renumber a parameter id.** Songs save them.
- **Change the offsets in `host/clap-host.js` only together with `tests/layout.cpp`**, which lets the compiler check them.
- **Tests never open a real camera or sound card.** `tests/chrome.mjs` starts its own Chrome with made-up ones.
- A document says what was measured, and how. A pass in headless Chrome says nothing about a real camera or another browser.

Commit messages are one line, `type: what changed`, for example `fix: the meter falls back to zero`.

## Other people's code

Code by somebody else needs a license that fits this project's, and a line in `THIRD-PARTY-NOTICES.md`. What you contribute is under the
[license of this repo](LICENSE).
