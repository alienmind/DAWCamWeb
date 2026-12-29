// Hello World in our own host, in Node. Copy this file for a module of your own.
import assert from 'node:assert/strict';
import test from 'node:test';
import { block, load, say, sine } from './tools.mjs';

test('helloworld: gain, a change inside a block, page to host', () => {
	const h = load('helloworld');
	h.activate(48000);
	const x = sine(128), out = block();
	h.process([x, x], out, null);
	assert.deepEqual(out[0], x, '0 dB changes nothing');
	h.setParam(2, 0); h.setParam(1, 24);
	for (let i = 0; i < 20; ++i) h.process([x, x], out, null);
	assert.deepEqual(out[0], x, 'off changes nothing');
	h.setParam(2, 1);
	for (let i = 0; i < 20; ++i) h.process([x, x], out, null);
	h.setParam(2, 0);
	for (let i = 0; i < 400; ++i) h.process([x, x], out, null);
	assert.deepEqual(out[0], x, 'off again: exactly the input');

	const g = load('helloworld'), ones = new Float32Array(128).fill(0.01);
	g.activate(48000);
	g.setParam(1, 24, 64);
	g.process([ones, ones], out, null);
	assert.equal(out[0][63], ones[0], 'before its time');
	assert.ok(out[0][64] > ones[0], 'from its time');

	const m = new DataView(new ArrayBuffer(12));
	m.setUint32(0, 1, true); m.setFloat64(4, -6, true);
	assert.ok(g.receive(say('P', new Uint8Array(m.buffer))));
	g.process([ones, ones], out, null);
	assert.deepEqual(g.changed, [{ id: 1, value: -6 }]);
});
