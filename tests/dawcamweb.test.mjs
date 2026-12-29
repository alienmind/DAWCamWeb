// DAWCamWeb in our own host, in Node: when a take starts, what is in it, and what is saved.
import assert from 'node:assert/strict';
import test from 'node:test';
import { block, load, say, sine } from './tools.mjs';

test('dawcamweb: takes start, hold, end and are dropped; the sound stays as it is', () => {
	const seen = [], h = load('dawcamweb', { send: (m) => { if (new Uint8Array(m)[0] === 77) seen.push(m.slice(4)); return true; } });
	h.activate(48000);
	h.receive(say('H'));
	let n = 0;
	const fed = [], run = (seconds, transport) => {
		for (const end = n + Math.round(seconds * 48000 / 128); n < end; ++n) {
			const x = [sine(128, n * 128), sine(128, n * 128 + 50)], out = block();
			h.process(x, out, { seconds: 0, ...transport });
			h.idle();
			if (out[0].some((v, i) => v !== x[0][i]) || out[1].some((v, i) => v !== x[1][i])) assert.fail('the sound changed');
			fed.push(x[0]);
		}
	};
	const play = { playing: true }, stop = { playing: false };
	run(1, stop); run(2, play); run(1, stop); run(2, play); run(4, stop);   // a short stop stays in one take
	run(0.5, play); run(4, stop);                                            // too short
	h.setParam(3, 1); run(2, play); run(2, { ...play, recording: true }); run(4, stop);   // follows recording only
	h.setParam(1, 1); run(1.5, stop); h.setParam(1, 0); run(1, stop);         // Rec ends at once
	const all = seen.map((m) => { const d = new DataView(m); return { kind: d.getUint32(0, true), take: d.getUint32(4, true), now: d.getFloat64(8, true), value: d.getFloat64(16, true), sound: new Float32Array(m, 24) }; });
	const takes = [1, 2, 3, 4].map((t) => {
		const own = all.filter((m) => m.take === t && m.kind !== 4), from = own[0].now, sound = own.filter((m) => m.kind === 2);
		assert.equal(own[0].kind, 1); assert.equal(own.at(-1).kind, 3);
		let at = from;
		for (const s of sound) { assert.equal(s.value, at, 'no hole'); at += s.sound.length / 2; assert.equal(s.now, at); }
		assert.equal(at, own.at(-1).now);
		assert.equal(sound[0].sound[2 * 5], fed[from / 128][5], 'the right sound');
		return { from: from / 48000, seconds: (at - from) / 48000, keep: own.at(-1).value };
	});
	const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a}, not ${b}`);
	near(takes[0].from, 1); near(takes[0].seconds, 8); assert.equal(takes[0].keep, 1);
	near(takes[1].seconds, 3.5); assert.equal(takes[1].keep, 0);
	near(takes[2].seconds, 5); assert.equal(takes[2].keep, 1);
	near(takes[3].seconds, 1.5); assert.equal(takes[3].keep, 1);
	assert.equal(all.filter((m) => m.kind === 1).length, 4);
});

test('dawcamweb: Rec is off again after loading, the rest is kept', () => {
	const h = load('dawcamweb'), b = load('dawcamweb');
	h.activate(48000); b.activate(48000);
	h.setParam(1, 1); h.setParam(5, 0);
	h.process(block(), block(), null);
	assert.ok(b.loadState(h.saveState()));
	assert.deepEqual([h.getParam(1), b.getParam(1), b.getParam(5)], [1, 0, 0]);
});
