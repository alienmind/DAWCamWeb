# Facts

Measured on 2026-12-29 on one Windows 11 PC, Chrome headless, wasi-sdk 35 (clang 23), CLAP 1.2.7, Node 24.

- Hello World is a file of 59 KB.
- A frame without an origin cannot use the camera.
- Chrome leaves the page's own tab out of the screen list, unless `selfBrowserSurface: 'include'` is given.
- The screen can only be picked by a click, each time the page is opened. A plugin cannot do it on its own.
- `MediaStreamTrackProcessor` in a page is Chrome's. The standard has it in Workers only: Safari and Firefox need another way.
