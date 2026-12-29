// DAWCamWeb in Chrome: takes of a made-up camera and of this tab, read back from the files.
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';
import { sleep } from './chrome.mjs';

export const options = { args: ['--auto-select-tab-capture-source-by-title=WebDaw host'], permissions: ['videoCapture'] };
const root = resolve(import.meta.dirname, '..');

export default async function ({ page, check }) {
	const { run, until } = page;
	await build({ entryPoints: [join(root, 'tests/dawcamweb.analyse.js')], bundle: true, format: 'iife', outfile: join(root, 'build/tests/analyse.js') });

	await page.load('dawcamweb');
	const inside = (code) => run(`const doc = document.querySelector('iframe').contentDocument; ${code}`);
	await until("document.querySelector('iframe').contentDocument.querySelector('#controls:not([disabled])')", 5, 'the plugin page');
	// A folder of the page's own storage instead of the dialog.
	await inside("const w = document.querySelector('iframe').contentWindow; w.showDirectoryPicker = async () => (await w.navigator.storage.getDirectory()).getDirectoryHandle('picked', { create: true });");
	for (const kind of ['camera', 'screen']) {
		await inside(`doc.getElementById('${kind}').click();`);
		await until(`document.querySelector('iframe').contentDocument.getElementById('${kind}').ariaPressed === 'true'`, 10, `the ${kind}`);
	}
	await sleep(1000);

	// The white changes a little all the time: Chrome leaves out a change after which nothing moves, up to 250 ms (doc/dawcamweb.md).
	// A flash and a click at the same time, once a second, while the transport plays for 8 s. busy: the page stands still for that many ms, 4 times a second.
	const jam = async (busy = 0) => {
		await run(`
			const { context, plugin, transport, update } = webdaw, white = document.createElement('div');
			white.style.cssText = 'position:fixed;inset:0;background:#fff;visibility:hidden;z-index:9';
			document.body.append(white);
			const buffer = new AudioBuffer({ length: 480, sampleRate: context.sampleRate }), d = buffer.getChannelData(0);
			for (let i = 0; i < 480; ++i) d[i] = 0.8 * Math.sin(i / 48000 * 2 * Math.PI * 1000);
			transport.playing = true; update();
			const start = context.currentTime + 1, times = Array.from({ length: 7 }, (_, i) => start + i);
			for (const t of times) { const s = new AudioBufferSourceNode(context, { buffer }); s.connect(plugin.node); s.start(t); }
			const draw = () => { const now = context.currentTime; white.style.visibility = times.some((t) => now >= t && now < t + 0.25) ? 'visible' : 'hidden'; white.style.background = white.style.background === 'rgb(255, 255, 255)' ? '#fefefe' : '#fff'; if (now < start + 8) requestAnimationFrame(draw); else white.remove(); };
			draw();
			if (${busy}) { const timer = setInterval(() => { for (const end = performance.now() + ${busy}; performance.now() < end;); if (context.currentTime > start + 7) clearInterval(timer); }, 250); }`);
		await sleep(8000);
		await run('webdaw.transport.playing = false; webdaw.update();');
	};
	const saved = (n) => until(`(() => { const l = [...document.querySelector('iframe').contentDocument.querySelectorAll('#takes li')]; return l.length === ${n} && l.map((x) => ({ ...x.dataset })); })()`, 20, `${n} saved files`);
	await run(`await new Promise((r) => { const s = document.createElement('script'); s.src = '/build/tests/analyse.js'; s.onload = r; document.head.append(s); });`);
	const delay = await run('return codecDelay();');
	check(Math.abs(delay) < 0.001, `the AAC encoder moves the sound by ${(delay * 1000).toFixed(2)} ms`);
	const report = { delay, takes: [] };
	report.screen = await inside("const v = doc.getElementById('screen-view'), t = v.srcObject.getVideoTracks()[0]; return { label: t.label, settings: t.getSettings() };");
	const look = async (t, { sync = true, folder = '' } = {}) => {
		const r = await run(`return analyse('${t.name}', '${folder}');`), kind = t.name.split('_').at(-1).replace('.mp4', '');
		report.takes.push({ ...t, ...r });
		const seconds = Number(t.seconds);
		console.log(`  ${kind}: ${r.video.width}x${r.video.height} ${r.video.codec}, ${r.video.frames} pictures, longest gap ${(r.video.longestGap * 1000).toFixed(0)} ms, ${t.refused} left out, ${r.audio.codec}, ${(r.bytes / 1e6).toFixed(1)} MB`);
		check(Math.abs(seconds - 11) < 0.3, `${kind}: the take lasts ${seconds.toFixed(2)} s: 8 s and the 3 s hold`);
		check(t.holes === '0', `${kind}: no gap in the sound`);
		check(r.video.first < 0.05 && Math.abs(r.video.last - seconds) < 0.15 && Math.abs(r.audio.last - seconds) < 0.1, `${kind}: picture (${r.video.first.toFixed(3)} to ${r.video.last.toFixed(3)} s) and sound (to ${r.audio.last.toFixed(3)} s) cover all of it`);
		check(r.audio.clicks.length === 7 && r.audio.clicks.every((c, i) => !i || Math.abs(c - r.audio.clicks[i - 1] - 1) < 0.001), `${kind}: 7 clicks, 1 s apart`);
		if (!sync) return r;
		// One may be late: Chrome's own capture delivers a picture up to 250 ms late now and then (doc/dawcamweb.md).
		const skew = r.video.flashes.map((f, i) => (f - r.audio.clicks[i]) * 1000);
		check(skew.length === 7 && skew.filter((x) => Math.abs(x) < 100).length >= 6 && skew.every((x) => x > -50 && x < 300), `${kind}: the flash comes after the click by ${skew.map((x) => x.toFixed(0)).join(', ')} ms`);
		return r;
	};

	// 1. One file with both.
	await jam();
	let takes = await saved(1);
	check(takes[0].name.endsWith('_jam.mp4'), `one file: ${takes[0].name}`);
	const both = await look(takes[0]);
	check(both.video.cornerColours > 10, `the camera moves in the corner: ${both.video.cornerColours} colours there`);

	// 2. After the sound stood still for 4 s, on a page that is busy 60 % of the time.
	await run('await webdaw.context.suspend(); await new Promise((r) => setTimeout(r, 4000)); await webdaw.context.resume();');
	console.log('after a rest, on a busy page:');
	await jam(150);
	takes = await saved(2);
	const busy = await look(takes[0], { sync: false });
	// The page that flashes is the busy one: it draws up to 250 ms late and leaves some flashes out. Each is compared with the click before it.
	const skews = busy.video.flashes.map((f) => Math.min(...busy.audio.clicks.map((c) => f - c).filter((x) => x > -0.05)) * 1000);
	check(skews.length >= 4 && skews.every((x) => x < 350), `${skews.length} of 7 flashes were drawn, after the click by ${skews.map((x) => x.toFixed(0)).join(', ')} ms`);

	// 3. Two files, into a folder.
	await inside("doc.getElementById('one-file').click(); doc.getElementById('folder').click();");
	await until("document.querySelector('iframe').contentDocument.getElementById('folder').textContent === 'Folder: picked'", 5, 'the folder');
	await jam();
	takes = await saved(4);
	for (const t of takes.slice(0, 2)) await look(t, { sync: t.name.endsWith('_screen.mp4'), folder: 'picked' });
	const left = await run("const n = []; for await (const [k, h] of (await navigator.storage.getDirectory()).entries()) if (h.kind === 'file') n.push(k); return n;");
	check(left.length === 2, `the takes in the folder left the browser's storage: ${left.length} files there`);
	writeFileSync(join(root, 'tmp/browser-report.json'), JSON.stringify(report, null, '\t'));
	writeFileSync(join(root, 'tmp/jam.png'), Buffer.from(await run(`return still('${both.name}', 4.1);`), 'base64'));
	const label = report.screen.settings.displaySurface;
	check(label === 'browser', `the screen is this tab: ${label}`);
	const shot = await page.shot(); writeFileSync(join(root, 'tmp/dawcamweb.png'), shot);
}
