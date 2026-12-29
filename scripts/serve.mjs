// The host page on this computer only. It serves host/, build/*.wasm and, for the tests, build/tests/.
import { createReadStream, existsSync, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm' };

export function serve(port = 5180) {
	const server = createServer((q, r) => {
		const path = new URL(q.url, 'http://x').pathname;
		if (path === '/') return r.writeHead(302, { location: '/host/' }).end();
		if (path === '/plugins.json') return r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(
			existsSync(join(root, 'build')) ? readdirSync(join(root, 'build')).filter((f) => f.endsWith('.wasm')).map((f) => f.slice(0, -5)) : []));
		const name = path === '/host/' ? '/host/index.html' : path, file = join(root, name);
		if (!/^\/(host\/[\w-]+\.(html|js)|build\/[\w-]+\.wasm|build\/tests\/[\w-]+\.(html|js))$/.test(name) || !existsSync(file) || !statSync(file).isFile()) return r.writeHead(404).end('not found');
		r.writeHead(200, { 'content-type': TYPES[extname(file)], 'cache-control': 'no-store' });
		createReadStream(file).pipe(r);
	});
	return new Promise((done, fail) => server.once('error', fail).listen(port, '127.0.0.1', () => done(server)));
}
if (resolve(process.argv[1]) === import.meta.filename) {
	const server = await serve(Number(process.argv[2] ?? 5180));
	console.log(`http://127.0.0.1:${server.address().port}/`);
}
