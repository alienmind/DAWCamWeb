// A Chrome without a window, for the tests: a made-up camera, no sound card, a profile of its own. Nothing of this computer is recorded.
// Chrome's path: CHROME=... if it is not in the usual place.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serve } from '../scripts/serve.mjs';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Prints each check and counts the ones that failed. */
export function checks() {
	const check = (ok, text) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${text}`); check.failed += !ok; };
	check.failed = 0;
	return check;
}

/** args: more switches for Chrome. before: code in front of all that run() runs. status: an expression that says what the page shows. */
export async function openChrome({ check, args = [], before = '', status = "''" }) {
	const chrome = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => p && existsSync(p));
	if (!chrome) throw Error('Chrome not found: set CHROME');
	const profile = mkdtempSync(join(tmpdir(), 'webdaw-chrome-'));
	const browser = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1280,720',
		'--use-fake-device-for-media-stream', '--disable-audio-output', ...args, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
	const gone = new Promise((r) => browser.once('exit', r));
	let send;
	const close = async () => {
		if (send) send('Browser.close'); else browser.kill();
		await Promise.race([gone, sleep(5000)]);
		if (browser.exitCode === null) browser.kill();
		// Chrome may hold its files a moment longer: a folder left in the temporary folder is no failed test.
		try { rmSync(profile, { recursive: true, force: true, maxRetries: 25, retryDelay: 200 }); } catch (e) { console.log(`  not removed: ${e.message}`); }
	};
	try {
		const port = await new Promise((done, fail) => {
			let text = '';
			browser.stderr.on('data', (d) => { text += d; const m = /ws:\/\/[^:]+:(\d+)/.exec(text); if (m) done(m[1]); });
			setTimeout(() => fail(Error('Chrome did not start')), 20000).unref();
		});
		const target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
		const ws = new WebSocket(target.webSocketDebuggerUrl);
		await new Promise((r) => { ws.onopen = r; });
		let id = 0; const waiting = new Map();
		ws.onmessage = ({ data }) => {
			const m = JSON.parse(data);
			if (m.id) { waiting.get(m.id)(m); waiting.delete(m.id); }
			else if (m.method === 'Runtime.exceptionThrown') check(false, `error in the page: ${m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text}`);
			else if (m.method === 'Runtime.consoleAPICalled' && m.params.type !== 'log') console.log('  page:', ...m.params.args.map((a) => a.value ?? a.description));
		};
		send = (method, params = {}) => new Promise((done) => { waiting.set(++id, done); ws.send(JSON.stringify({ id, method, params })); });
		await send('Runtime.enable'); await send('Page.enable');
	} catch (e) { await close(); throw e; }
	/** Runs code in the page as if after a click, and gives what it returns. */
	const run = async (code) => {
		const { result, error } = await send('Runtime.evaluate', { expression: `(async () => { ${before} ${code} })()`, awaitPromise: true, returnByValue: true, userGesture: true });
		if (error || result.exceptionDetails) throw Error(error?.message ?? result.exceptionDetails.exception?.description);
		return result.result.value;
	};
	const until = async (condition, seconds, what) => {
		for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(100)) { const v = await run(`return ${condition}`); if (v) return v; }
		throw Error(`waited ${seconds} s for ${what}. Status: ${await run(`return ${status}`)}`);
	};
	/** permissions: what the page may do without asking, in the names of DevTools. */
	const go = async (url, permissions = []) => {
		if (permissions.length) await send('Browser.grantPermissions', { origin: new URL(url).origin, permissions });
		await send('Page.navigate', { url });
	};
	const shot = async () => Buffer.from((await send('Page.captureScreenshot')).result.data, 'base64');
	return { send, run, until, go, shot, close };
}

/** Our host page in a Chrome. load() opens a built plugin there, as its Load button does. */
export async function openHost({ check, args, permissions }) {
	const server = await serve(0);
	const stop = () => { server.close(); server.closeAllConnections(); };
	let page;
	try {
		page = await openChrome({ check, args, status: "document.getElementById('status')?.textContent + ' / ' + document.querySelector('iframe')?.contentDocument?.getElementById('status')?.textContent" });
		await page.go(`http://127.0.0.1:${server.address().port}/host/`, permissions);
		await page.until("document.getElementById('plugin')?.options.length", 10, 'the host page');
	} catch (e) { await page?.close(); stop(); throw e; }
	const load = async (name) => {
		await page.run(`document.getElementById('plugin').value = '${name}'; document.getElementById('load').click();`);
		await page.until(`window.webdaw?.plugin.info.page && document.querySelector('iframe')?.srcdoc.includes('<title>${name}<')`, 10, name);
	};
	return { ...page, load, close: async () => { await page.close(); stop(); } };
}
