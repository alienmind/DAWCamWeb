// node scripts/build.mjs [module...]: modules/<name> -> build/<name>.wasm, one CLAP plugin with its page inside.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { build } from 'esbuild';

const root = resolve(import.meta.dirname, '..');
const sdk = join(root, '.tools/wasi-sdk');
export const clang = join(sdk, 'bin/clang++');
export const flags = ['--target=wasm32-wasip1', `--sysroot=${join(sdk, 'share/wasi-sysroot')}`, '-std=c++20', '-O3', '-msimd128',
	'-fno-exceptions', '-fno-rtti', '-Wall', '-Wextra', '-Wno-missing-field-initializers',
	`-I${join(root, 'core')}`, `-I${join(root, 'core/shims')}`, `-I${join(root, '.tools/clap/include')}`];
const run = promisify(execFile);

/** One HTML file: the module's ui/main.js and ui/style.css, bundled. A ui/worker.js is bundled too, as the text `import text from '@webdaw/worker'`. */
export async function buildPage(name) {
	const ui = join(root, 'modules', name, 'ui'), worker = join(ui, 'worker.js');
	const bundle = async (entry, plugins = []) => (await build({ entryPoints: [entry], bundle: true, minify: true, write: false, format: 'iife', target: 'es2022', plugins,
		alias: { '@webdaw/bridge': join(root, 'core/ui/bridge.js') }, nodePaths: [join(root, 'node_modules')], legalComments: 'inline' })).outputFiles[0].text;
	const js = await bundle(join(ui, 'main.js'), [{ name: 'worker', setup(b) {
		b.onResolve({ filter: /^@webdaw\/worker$/ }, () => ({ path: worker, namespace: 'worker' }));
		b.onLoad({ filter: /.*/, namespace: 'worker' }, async () => ({ contents: await bundle(worker), loader: 'text' }));
	} }]);
	const css = existsSync(join(ui, 'style.css')) ? readFileSync(join(ui, 'style.css'), 'utf8') : '';
	const body = existsSync(join(ui, 'body.html')) ? readFileSync(join(ui, 'body.html'), 'utf8') : '<main></main>';
	const script = js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
	return `<!doctype html><html lang="en"><meta charset="utf-8"><title>${name}</title><style>${css}</style><body>${body}<script>${script}</script></body></html>\n`;
}

export async function buildModule(name) {
	const dir = join(root, 'modules', name), out = join(root, 'build', name);
	const config = JSON.parse(readFileSync(join(dir, 'module.json'), 'utf8'));
	mkdirSync(out, { recursive: true });
	writeFileSync(join(out, 'page.html'), await buildPage(name));
	writeFileSync(join(out, 'page.cpp'), 'extern const unsigned char uiPage[] = {\n#embed "page.html"\n};\nextern const unsigned int uiPageSize = sizeof(uiPage);\n');
	const sources = config.sources.map((s) => resolve(dir, s));
	for (const s of sources) if (!existsSync(s)) throw Error(`${name}: ${s} is missing. ${config.needs ?? ''}`);
	const wasm = join(root, 'build', `${name}.wasm`);
	const { stderr } = await run(clang, [...flags, '-Wno-c23-extensions', '-mexec-model=reactor', ...(config.include ?? []).map((i) => `-I${resolve(dir, i)}`),
		join(root, 'core/clap_entry.cpp'), join(out, 'page.cpp'), ...sources,
		'-Wl,--export-table,--growable-table,--export=clap_entry,--export=malloc,--export=free,--strip-all', '-o', wasm]);
	if (stderr) console.error(stderr);
	return { name, wasm, bytes: readFileSync(wasm).length };
}

if (resolve(process.argv[1]) === import.meta.filename) {
	const names = process.argv.length > 2 ? process.argv.slice(2) : readdirSync(join(root, 'modules')).filter((n) => existsSync(join(root, 'modules', n, 'module.json')));
	for (const r of await Promise.all(names.map(buildModule))) console.log(`${r.name}: ${r.wasm} (${(r.bytes / 1024).toFixed(0)} KB)`);
}
