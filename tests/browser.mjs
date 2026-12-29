// The plugins in a real Chrome without a window: runs every tests/<module>.browser.mjs, one after the other.
//   node tests/browser.mjs [module...]
// Such a file exports a function that gets { page, check }, and may export `options` for openHost (tests/chrome.mjs).
import { mkdirSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { checks, openHost } from './chrome.mjs';

const here = import.meta.dirname, asked = process.argv.slice(2), check = checks();
mkdirSync(resolve(here, '../tmp'), { recursive: true });
for (const file of readdirSync(here).filter((f) => f.endsWith('.browser.mjs') && (!asked.length || asked.includes(f.replace('.browser.mjs', ''))))) {
	console.log(file.replace('.browser.mjs', ''));
	let page;
	try {
		const { default: run, options } = await import(pathToFileURL(join(here, file)));
		page = await openHost({ check, ...options });
		await run({ page, check });
	} catch (e) { check(false, e.message); }
	await page?.close();
}
console.log(check.failed ? `${check.failed} FAILED` : 'ALL PASSED');
process.exit(check.failed ? 1 : 0);
