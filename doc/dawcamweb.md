# DAWCamWeb

## How it works

Made for the web from the start: WebAssembly, WebCodecs and mediabunny.

The module passes the sound through and decides when takes start and end, counted in samples. It sends the sound of a take to the page.
The page gets the camera and the screen by a click. A Worker puts the two pictures together, the camera in a corner, encodes them and
the sound, and writes one MP4 into the browser's own file system (OPFS) while it runs, so a busy page does not stop the take.

Sync: every message carries the sample position at its end. The page takes the smallest delay it has seen as the relation of the two clocks,
and does the same for the time stamps of the pictures. So it works in any host, without a clock from it.

## Measured

On 2026-12-29 on one Windows 11 PC, Chrome headless. The file is 320 KB, most of it mediabunny.

### DAWCamWeb in Chrome

`npm run test:browser`. Chrome's made-up camera, this tab as the screen, no sound card.

- Clicks in the file are 1 s apart, and the sound has no gap.
- A flash made with a click is within 100 ms of it for at least 6 of 7. The first one was 200 to 218 ms late in some runs: Chrome's capture of
  a tab is late now and then. The check allows 300 ms for it.
- Not measured: a real camera (its own delay adds to the picture), real sound output, a long take, another browser.

### DAWCamWeb in strdltn

`npm run test:strdltn`. DAWCamWeb on the master of a song in a VS Code window, its page in headless Chrome, that window as the screen, a made-up camera.

- A take of 12.2 s: H.264 800x500 and AAC, 10 clicks 1 s apart, no gap in the sound, longest gap between two pictures 299 ms.
  In later runs that gap was 75 to 559 ms. Why is not known.
- The end of a take reaches the page late, because strdltn sends messages in batches: files had up to 0.5 s of picture after the sound. A picture now
  waits until the sound is there. In 3 runs, 6 takes, the last picture was at most 43 ms before the end and none came after it.
- A take started while the song rests begins in silence, and the song comes in.

## Open

1. **A real camera and a long take.** 10 minutes, camera and screen, while a page plays music: pictures left out, sound gaps, memory, sync at the
   start and at the end.
2. **Clock drift.** Pictures use the page's clock, sound the sound card's. At 50 millionths apart they are 180 ms off after an hour. The clock
   estimate follows during a take, over the last 10 to 20 s. Not measured on a long one.
3. **The longest gap between two pictures**, up to 559 ms, and its cause.
4. Say how much space is left. Choice of camera and quality.
5. Safari and Firefox: nothing was tried there.
6. The strdltn website: its editor does not exist yet. There the page of the plugin is a frame of the site, with camera and screen.
7. mediabunny is under MPL-2.0: its notice must stay in the page.
