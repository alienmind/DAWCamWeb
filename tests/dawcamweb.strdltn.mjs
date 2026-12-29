// DAWCamWeb in strdltn, for real: strdltn's integration test opens a VS Code window and plays a song with DAWCamWeb on its master,
// and this script is the user's browser: a Chrome of its own without a window, with a made-up camera. It films the test's VS
// Code window, found by its title, records two rounds of the song, and reads the file back.
//   node tests/dawcamweb.strdltn.mjs [path of strdltn]      The song of the test is silent on the speakers.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';
import { checks, openChrome, sleep } from './chrome.mjs';

const root = resolve(import.meta.dirname, '..'), strdltn = resolve(process.argv[2] ?? join(root, '../strdltn'));
const shots = join(root, 'tmp/strdltn');
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });
await build({ entryPoints: [join(root, 'tests/dawcamweb.analyse.js')], bundle: true, format: 'iife', outfile: join(root, 'build/tests/analyse.js') });
const check = checks();

const vscode = spawn(process.execPath, ['scripts/test-vscode.mjs'], { cwd: strdltn, stdio: ['ignore', 'pipe', 'pipe'],
	env: { ...process.env, STRDLTN_TEST_ONLY: 'plugins', STRDLTN_SHOTS_DIR: shots, STRDLTN_PLUGIN_BROWSER: join(root, 'build/dawcamweb.wasm') } });
let log = '';
for (const s of [vscode.stdout, vscode.stderr]) s.on('data', (d) => { log += d; });
const ended = new Promise((r) => vscode.once('exit', r));
const file = join(shots, 'plugin-address.json'), ask = (name) => writeFileSync(join(shots, `plugin-${name}.command`), '');
let page;
try {
	for (let i = 0; !existsSync(file); ++i) { if (i > 1800 || vscode.exitCode !== null) throw Error('strdltn gave no address'); await sleep(100); }
	await sleep(200);
	const { address } = JSON.parse(readFileSync(file, 'utf8'));
	page = await openChrome({ check, args: ['--auto-select-desktop-capture-source=Extension Development Host'], before: "const doc = document.querySelector('iframe')?.contentDocument;",
		status: "document.getElementById('note')?.textContent + ' / ' + doc?.getElementById('status')?.textContent" });
	const { run, until } = page;
	await page.go(address, ['videoCapture']);
	await until("doc?.querySelector('#controls:not([disabled])')", 15, 'DAWCamWeb to hear from strdltn');
	check(true, 'the page of DAWCamWeb talks with the plugin on the master of the song');
	for (const kind of ['camera', 'screen']) {
		await run(`doc.getElementById('${kind}').click();`);
		await until(`doc.getElementById('${kind}').ariaPressed === 'true'`, 15, `the ${kind}`);
	}
	const screen = await run("const t = doc.getElementById('screen-view').srcObject.getVideoTracks()[0]; return { label: t.label, ...t.getSettings() };");
	check(screen.displaySurface === 'window', `the screen is a window: ${screen.displaySurface} ${screen.width}x${screen.height}`);
	await sleep(1000);
	await run(readFileSync(join(root, 'build/tests/analyse.js'), 'utf8'));
	const saved = (n) => until(`(() => { const l = [...doc.querySelectorAll('#takes li')]; return l.length === ${n} && l.map((x) => ({ ...x.dataset })); })()`, 25, `${n} saved takes`);
	const report = {};
	const look = async (take, what) => {
		const r = report[what] = { ...take, ...await run(`return analyse('${take.name}', '');`) }, c = r.audio.clicks, gaps = c.slice(1).map((x, i) => x - c[i]);
		console.log(`  ${what}: ${Number(r.seconds).toFixed(2)} s, ${r.video.width}x${r.video.height} ${r.video.codec}, ${r.video.frames} pictures, longest gap ${(r.video.longestGap * 1000).toFixed(0)} ms, ${r.audio.codec}, ${c.length} clicks, ${(r.bytes / 1e6).toFixed(1)} MB`);
		check(r.holes === '0', `${what}: no gap in the sound`);
		check(Math.abs(r.video.last - r.seconds) < 0.15 && Math.abs(r.audio.last - r.seconds) < 0.1, `${what}: picture and sound cover all of it`);
		return { r, c, even: gaps.every((g) => Math.abs(g - 1) < 0.002), gaps };
	};
	// 1. AutoRec: Play in VS Code starts the take, Stop ends it.
	ask('play');
	await sleep(9000);
	ask('stop');
	const auto = await look((await saved(1))[0], 'AutoRec');
	check(auto.c.length >= 6 && auto.even, `AutoRec: ${auto.c.length} clicks of the song, 1 s apart`);
	// 2. Rec by hand, with the song stopped at first and started during the take. The sound of strdltn would rest 5 s after a stop.
	await sleep(7000);
	await run("doc.getElementById('rec').click();");
	await sleep(2000);
	ask('play');
	await sleep(6000);
	await run("doc.getElementById('rec').click();");
	const rest = await run("return doc.getElementById('auto').checked;");
	ask('stop');
	const hand = await look((await saved(rest ? 1 + 1 : 2))[0], 'Rec');
	check(hand.c.length >= 3 && hand.even && hand.c[0] > 1, `Rec: starts in silence, the song comes in at ${hand.c[0]?.toFixed(2)} s, ${hand.c.length} clicks 1 s apart`);
	writeFileSync(join(shots, 'jam.png'), Buffer.from(await run(`return still('${auto.r.name}', 5);`), 'base64'));
	// A setting of the plugin, for the song.
	await run("const s = doc.getElementById('size'); s.value = 40; s.dispatchEvent(new (doc.defaultView.Event)('input'));");
	await sleep(1500);
	writeFileSync(join(shots, 'plugin-page.png'), await page.shot());
	writeFileSync(join(shots, 'report.json'), JSON.stringify({ screen, report }, null, '\t'));
} catch (e) { check(false, e.message); }
await page?.close();
writeFileSync(join(shots, 'plugin-done.json'), JSON.stringify({ failed: check.failed }));
await ended;
writeFileSync(join(shots, 'vscode.log'), log);
const line = /"browserLine": "(.*)"/.exec(log)?.[1];
check(/@master 1 wclap .*id=eu\.alienmind\.dawcamweb state=/.test(line ?? ''), `the setting is in the song: ${line}`);
check(vscode.exitCode === 0 && !/FAIL/.test(log), 'the test of strdltn passed');
console.log(check.failed ? `${check.failed} FAILED: ${join(shots, 'vscode.log')}` : 'ALL PASSED');
process.exit(check.failed ? 1 : 0);
