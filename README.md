# DAWCamWeb

[![CI](https://github.com/alienmind/DAWCamWeb/actions/workflows/ci.yml/badge.svg)](https://github.com/alienmind/DAWCamWeb/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/alienmind/DAWCamWeb)](https://github.com/alienmind/DAWCamWeb/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

An audio plugin for web pages that records a jam as a video: the screen, the camera in a corner, and the sound, in one MP4. It is a WebCLAP
plugin: a [CLAP](https://cleveraudio.org) plugin compiled to WebAssembly, one `.wasm` file with its interface inside.

![DAWCamWeb films a strdltn window, with Chrome's test camera in the corner](doc/dawcamweb.png)

It is the first proof of concept for WebCLAP plugins in [strdltn](https://github.com/alienmind/strdltn), a live coding DAW built on Strudel. The picture shows it
filming a strdltn window, with Chrome's test picture as the camera.

**State: early.** It records in Chrome, with the sound free of gaps, in tests with a made-up camera. A real camera, takes of many minutes, Firefox and
Safari are not tested yet. [Tell us](https://github.com/alienmind/DAWCamWeb/issues) how it goes on your computer.

## What it does

- **Rec** by hand, or **AutoRec**: a take starts when the song plays and ends 3 s after it stops.
- The camera over the screen, in the corner and at the size you pick, or two files.
- Takes stay in the browser until you download them, or go to a folder you pick once.
- Everything happens on your computer. Nothing is uploaded.
- The sound passes through unchanged.

## Get it

[`dawcamweb.wasm`](https://github.com/alienmind/DAWCamWeb/releases/latest/download/dawcamweb.wasm) of the latest release, for a host of WebCLAP plugins. It was tested in the
host page of this repo and in strdltn, where support for plugins is in development. In a DAW with VST plugins, use [DAWCam](https://github.com/alienmind/dawcam), a separate project.

## Build it

You need Node 24, Git and Chrome or Edge. Windows, macOS or Linux.

```
npm install
npm run setup          # the compiler and the CLAP headers, into .tools: 200 MB, on Windows 700 MB
npm run build          # build/dawcamweb.wasm
npm run serve          # http://127.0.0.1:5180/  pick dawcamweb, Load
```

```
npm test                 # when a take starts and what is in it, in Node
npm run test:browser     # takes in Chrome without a window, read back from the files
npm run test:strdltn     # on a song in strdltn, which has to be cloned and installed next to this folder
```

The plugin is in `modules/dawcamweb`. The rest comes from the scaffold [WebDawPlugin](https://github.com/alienmind/WebDawPlugin); to get its changes:
`git remote add upstream https://github.com/alienmind/WebDawPlugin.git` once, then `git fetch upstream` and `git merge upstream/main`.

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) says how, and [doc/dawcamweb.md](doc/dawcamweb.md) how it works, what was measured and what is open. A good first step is to try it with
your camera and browser and open an issue with what you saw.

## License

[MIT](LICENSE). [mediabunny](https://github.com/Vanilagy/mediabunny), which writes the MP4, is under MPL-2.0: see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
