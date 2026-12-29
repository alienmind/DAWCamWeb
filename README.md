# WebDawPlugin

[![CI](https://github.com/alienmind/WebDawPlugin/actions/workflows/ci.yml/badge.svg)](https://github.com/alienmind/WebDawPlugin/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A scaffold for audio plugins that run in a web page. A plugin is one `.wasm` file: a [CLAP](https://cleveraudio.org) plugin compiled to
WebAssembly (WebCLAP), with its interface inside, made with HTML, CSS and JavaScript.

![Hello World in the host page](doc/helloworld.png)

`modules/helloworld` is a complete small plugin: a gain with a switch and a level meter. The rest is shared: `core/` puts CLAP around a
plugin, `host/` plays one in a page, `scripts/` and `tests/` build and check it.

## Start

You need Node 24, Git and a browser. Windows, macOS or Linux.

```
npm install
npm run setup          # the compiler and the CLAP headers, into .tools: 200 MB, on Windows 700 MB
npm run build
npm run serve          # http://127.0.0.1:5180/
```

## Your own plugin

1. Make your repo: "Use this template" on GitHub, or, to get later changes of the scaffold with `git merge upstream/main`:

   ```
   git clone -o upstream https://github.com/alienmind/WebDawPlugin.git MyPlugin
   cd MyPlugin
   git remote add origin <your repo>
   ```
2. `npm run new my-plugin` copies Hello World to `modules/my-plugin`. Set its id and vendor in `plugin.cpp`.
3. Add only files of your own: `modules/my-plugin/`, `tests/my-plugin.test.mjs`, `tests/my-plugin.browser.mjs`, `doc/my-plugin.md`. Then the
   scaffold merges without conflicts, but for `README.md` and `package.json`.

[doc/PORTING.md](doc/PORTING.md) says how to bring a VST3 plugin over.

## Checks

```
npm test                 # the built plugins in our host, in Node
npm run test:browser     # in Chrome without a window, with a made-up camera and no sound card
```

[doc/ARCHITECTURE.md](doc/ARCHITECTURE.md): how it works. [doc/FACTS.md](doc/FACTS.md): what was measured. [doc/PLAN.md](doc/PLAN.md): what is open.

## Plugins made from it

- [DAWCamWeb](https://github.com/alienmind/DAWCamWeb) records a jam as a video: the screen, the camera and the sound.

A plugin made from this scaffold runs in the host page here, and in [strdltn](https://github.com/alienmind/strdltn), a live coding DAW, where support for
WebCLAP plugins is in development.

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) says how. A plugin you made from this scaffold is welcome in the list above.

## License

[MIT](LICENSE). A plugin made from it may have a license of your choice; keep the notice of this one for the shared code.
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) lists what else goes into a plugin.
