// Fetches the compiler and the CLAP headers into .tools, checked against a fixed sum or tag.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const tools = resolve(import.meta.dirname, '../.tools');
const SDK = {
	'win32-x64': ['wasi-sdk-35.0-x86_64-windows', '1b7b1a913800d15a033e70ec0d2ea5809023e683e08d0d57fd88c752545935ab'],
	'win32-arm64': ['wasi-sdk-35.0-arm64-windows', '954213d3a1dd008ae82d0b028a1721f51dc1dd4c41b1ec12595b8c7ebff4e7c5'],
	'linux-x64': ['wasi-sdk-35.0-x86_64-linux', '92848e3c1e3ba924d88489232ab916af7e7ff143ae9dd5f0e437ee0ba4e88d72'],
	'linux-arm64': ['wasi-sdk-35.0-arm64-linux', '9f80f1cf1a9fcbcd205a9ac1f0a73b3e979b1f21a91838969429a4fd6401c76d'],
	'darwin-x64': ['wasi-sdk-35.0-x86_64-macos', '6499bc021cfe4d9130505ea54e3fa2334c994db8839051fb400eefbbe55f3b52'],
	'darwin-arm64': ['wasi-sdk-35.0-arm64-macos', '257b6c4cf1fa06006418c59e7c53a5ccf7d7020a8f18698ddef5550c17db3109'],
}[`${process.platform}-${process.arch}`];
const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: 'inherit', cwd: tools });

mkdirSync(tools, { recursive: true });
if (!existsSync(join(tools, 'wasi-sdk'))) {
	if (!SDK) throw Error('There is no wasi-sdk 35 for this system');
	const [name, sum] = SDK, file = join(tools, 'sdk.tar.gz');
	run('curl', '-sSfL', '-o', 'sdk.tar.gz', `https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-35/${name}.tar.gz`);
	const hash = createHash('sha256');
	for await (const part of createReadStream(file)) hash.update(part);
	if (hash.digest('hex') !== sum) throw Error('wasi-sdk: wrong checksum');
	run('tar', 'xzf', 'sdk.tar.gz');
	renameSync(join(tools, name), join(tools, 'wasi-sdk'));
	rmSync(file);
}
if (!existsSync(join(tools, 'clap')))
	run('git', 'clone', '-q', '--depth', '1', '--branch', '1.2.7', 'https://github.com/free-audio/clap.git', 'clap');
console.log('tools ready');
