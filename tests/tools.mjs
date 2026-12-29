// What the tests of every module need: a built plugin in our host in Node, and small signals.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ClapHost } from '../host/clap-host.js';

export const root = resolve(import.meta.dirname, '..');
export const load = (name, hooks) => new ClapHost(new WebAssembly.Module(readFileSync(join(root, `build/${name}.wasm`))), hooks);
export const sine = (n, from = 0) => Float32Array.from({ length: n }, (_, i) => 0.25 * Math.sin((from + i) * 2 * Math.PI * 440 / 48000));
export const block = (n = 128) => [new Float32Array(n), new Float32Array(n)];
/** A message from a page: its kind and its body. */
export const say = (kind, body = []) => new Uint8Array([kind.charCodeAt(0), 0, 0, 0, ...body]).buffer;
