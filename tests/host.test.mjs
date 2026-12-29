// Every built plugin in our own host, in Node: what holds for all of them. Run npm run build first.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { clang, flags } from '../scripts/build.mjs';
import { block, load, root, say, sine } from './tools.mjs';

const built = readdirSync(join(root, 'build')).filter((f) => f.endsWith('.wasm')).map((f) => f.slice(0, -5));

test('offsets match the CLAP headers', () => { execFileSync(clang, [...flags, '-fsyntax-only', join(root, 'tests/layout.cpp')]); });

for (const name of built) test(`${name}: starts, has a page, keeps its state`, () => {
	const messages = [], h = load(name, { send: (m) => messages.push(m) > 0 });
	assert.match(h.descriptor.version, /^\d+\.\d+\.\d+$/);
	assert.equal(h.descriptor.features[0], 'audio-effect');
	const page = h.page();
	assert.match(page.type, /^text\/html/);
	assert.match(new TextDecoder().decode(page.bytes), /^<!doctype html>/);
	h.activate(48000);
	h.receive(say('H'));
	const init = JSON.parse(new TextDecoder().decode(messages[0].slice(4)));
	assert.equal(init.params.length, h.params().length);

	// The last one: a plugin may keep one out of its state, such as a Rec button, and that is mostly the first.
	const p = h.params().at(-1), out = block();
	const other = p.initial === p.max ? p.min : p.max;
	h.setParam(p.id, other);
	h.process([sine(128), sine(128)], out, null);
	assert.equal(h.getParam(p.id), other);
	const state = h.saveState();
	const b = load(name);
	assert.ok(b.loadState(state));
	assert.equal(b.getParam(p.id), other);
	assert.ok(!b.loadState(new Uint8Array([1, 2, 3])), 'a broken state is refused');
	b.destroy(); h.destroy();
});
