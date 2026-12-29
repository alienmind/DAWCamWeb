# Architecture

```
modules/<name>/plugin.cpp   the plugin: webclap::Module (core/webclap.h). Knows no CLAP
modules/<name>/ui/          main.js, style.css, body.html. Bundled into one HTML page inside the .wasm
modules/<name>/module.json  sources and include folders, relative to the module
core/clap_entry.cpp         CLAP around one Module: ports, parameters, state, latency, the page
core/ui/bridge.js           the page's side of the messages
core/shims/juce_core/       the few JUCE names that ported code uses
host/clap-host.js           a CLAP host in JavaScript, for AudioWorklet and Node
host/worklet.js, page.js    the plugin as an AudioNode, and its page in a frame
tests/host.test.mjs         what holds for every plugin; <name>.test.mjs and <name>.browser.mjs are the ones of a module
scripts/                    setup, build, new-module, serve
```

## Why CLAP

It is a plain C interface under MIT, it has a draft extension for web pages as the interface (`clap.webview/3`), and the same module could be
built as a native plugin later. The WebCLAP project uses the same way: CLAP for wasm32. Our files export what it asks for (`clap_entry`,
`malloc`, a table that can grow). strdltn, a live coding DAW, has a host of its own that runs them too. No host of anybody else was tried yet.

## One thread

The plugin runs on the page's audio thread, in plain memory. No threads and no shared memory, so a page needs no special headers
(COOP, COEP), and any site can host it. The price: `idle()`, `message()` and saving also run on the audio thread, between two blocks.
A heavy job (an analysis) must be cut in small parts, or go to a Worker with its own copy of the plugin.

`host/clap-host.js` writes the CLAP structs into the plugin's memory by offset. `tests/layout.cpp` lets the compiler check each offset. A
plugin can only call functions that are wasm themselves, so the host makes a small wasm module that passes calls on to JavaScript.

## Messages

Plugin and page exchange ArrayBuffers through the host. Byte 0 is the kind, bytes 1 to 3 are zero.

| Kind | Way | Body |
|---|---|---|
| `H` | page to plugin | none: the page is ready |
| `I` | plugin to page | JSON: name, version, sample rate, parameters |
| `P` | both | u32 id, f64 value |
| `M` | both | the module's own |

State is `WDP1`, a count, then id and value of each parameter, then what the module's `save()` gives. Unknown ids are skipped.

## Trust

By default a plugin's page runs in a frame without an origin: it reaches nothing of the page around it. A browser gives such a frame no
camera. A plugin with the features `webdaw:camera` or `webdaw:display-capture` gets them only if the host opens it as `trusted`, and then its
page shares the host page's origin. That is for our own plugins, never for one from the internet. The two feature names are ours, not CLAP's.
