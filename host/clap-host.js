// A small CLAP host for one plugin compiled to wasm32. Plain JavaScript without the DOM: it runs in an AudioWorklet and in Node.
// Everything is on one thread, so CLAP's [main-thread] and [audio-thread] calls only have to keep their order.
// No TextDecoder and no performance here: AudioWorkletGlobalScope does not have them.
//
// The offsets are those of CLAP 1.2.7 on wasm32. tests/layout.cpp lets the compiler check every one.
export const L = {
	entry: { init: 12, getFactory: 20 },
	factory: { count: 0, descriptor: 4, create: 8 },
	descriptor: { id: 12, name: 16, vendor: 20, version: 36, features: 44 },
	plugin: { init: 8, destroy: 12, activate: 16, deactivate: 20, start: 24, stop: 28, reset: 32, process: 36, extension: 40, onMainThread: 44 },
	host: { size: 48, name: 16, vendor: 20, url: 24, version: 28, extension: 32, restart: 36, process: 40, callback: 44 },
	process: { size: 40, steady: 0, frames: 8, transport: 12, inputs: 16, outputs: 20, inputCount: 24, outputCount: 28, inEvents: 32, outEvents: 36 },
	audio: { size: 24, data32: 0, channels: 8 },
	paramEvent: { size: 48, type: 5, id: 16, note: 24, port: 28, channel: 30, key: 32, value: 40 },
	transport: { size: 104, type: 9, flags: 16, beats: 24, seconds: 32, tempo: 40 },
	param: { size: 1320, id: 0, flags: 4, name: 12, min: 1296, max: 1304, initial: 1312 },
};
const MAX_EVENTS = 128, I = 0x7f, J = 0x7e, D = 0x7c;

/** Makes wasm functions out of JavaScript ones: only wasm functions may go in a plugin's table. */
function toWasm(functions) {
	const uleb = (n) => { const b = []; do { b.push((n & 127) | (n > 127 ? 128 : 0)); n >>>= 7; } while (n); return b; };
	const vec = (items) => [...uleb(items.length), ...items.flat()];
	const text = (s) => vec([...s].map((c) => [c.charCodeAt(0)]));
	const section = (id, body) => [id, ...uleb(body.length), ...body];
	const names = Object.keys(functions);
	const bytes = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0,
		...section(1, vec(names.map((n) => [0x60, ...vec(functions[n][0].map((t) => [t])), ...vec(functions[n][1].map((t) => [t]))]))),
		...section(2, vec(names.map((n, i) => [...text('e'), ...text(n), 0, ...uleb(i)]))),
		...section(7, vec(names.map((n, i) => [...text(n), 0, ...uleb(i)])))]);
	const e = Object.fromEntries(names.map((n) => [n, functions[n][2]]));
	return new WebAssembly.Instance(new WebAssembly.Module(bytes), { e }).exports;
}

export class ClapHost {
	/** @param {WebAssembly.Module} module  @param {{send?: (m: ArrayBuffer) => boolean, log?: (text: string) => void}} hooks */
	constructor(module, hooks = {}) {
		this.hooks = hooks;
		this.wantsCallback = this.wantsFlush = false;
		this.pending = [];     // parameter changes for the next block
		this.changed = [];     // changes the plugin reported
		const x = this.x = new WebAssembly.Instance(module, this.#wasi(module)).exports;
		x._initialize?.();
		this.table = x.__indirect_function_table;

		const f = toWasm({
			extension: [[I, I], [I], (h, id) => this.extensions[this.text(id)] ?? 0],
			request: [[I], [], () => {}],
			callback: [[I], [], () => { this.wantsCallback = true; }],
			flush: [[I], [], () => { this.wantsFlush = true; }],
			two: [[I, I], [], () => {}],
			three: [[I, I, I], [], () => {}],
			send: [[I, I, I], [I], (h, p, n) => Number(this.hooks.send?.(this.bytes(p, n)) ?? false)],
			size: [[I], [I], () => this.eventCount],
			get: [[I, I], [I], (l, i) => (i < this.eventCount ? this.events + i * L.paramEvent.size : 0)],
			push: [[I, I], [I], (l, e) => { this.#pushed(e); return 1; }],
			write: [[I, I, J], [J], (s, p, n) => { this.written.push(new Uint8Array(this.bytes(p, Number(n)))); return n; }],
			read: [[I, I, J], [J], (s, p, n) => {
				const part = this.toRead.subarray(0, Number(n));
				this.toRead = this.toRead.subarray(part.length);
				new Uint8Array(x.memory.buffer).set(part, p);
				return BigInt(part.length);
			}],
		});
		const first = this.table.grow(Object.keys(f).length), at = {};
		Object.keys(f).forEach((n, i) => { this.table.set(first + i, f[n]); at[n] = first + i; });
		const struct = (...words) => { const p = this.alloc(words.length * 4); words.forEach((w, i) => this.view().setUint32(p + i * 4, w, true)); return p; };
		this.extensions = {
			'clap.webview/3': struct(at.send),
			'clap.params': struct(at.two, at.three, at.flush),
			'clap.latency': struct(at.request),
			'clap.state': struct(at.request),
		};
		this.outStream = struct(0, at.write);
		this.inStream = struct(0, at.read);
		this.inEvents = struct(0, at.size, at.get);
		this.outEvents = struct(0, at.push);
		this.events = this.alloc(MAX_EVENTS * L.paramEvent.size);
		this.eventCount = 0;

		const host = this.host = this.alloc(L.host.size), v = this.view(), str = this.string('WebDaw host');
		[1, 2, 7].forEach((n, i) => v.setUint32(host + i * 4, n, true));
		const own = { name: str, vendor: str, url: this.string(''), version: this.string('0.0.1'), extension: at.extension, restart: at.request, process: at.request, callback: at.callback };
		for (const [k, value] of Object.entries(own)) this.view().setUint32(host + L.host[k], value, true);

		const entry = x.clap_entry.value;
		if (!this.call(entry, L.entry.init, this.string('/'))) throw Error('clap_entry.init failed');
		const factory = this.call(entry, L.entry.getFactory, this.string('clap.plugin-factory'));
		if (!factory || this.call(factory, L.factory.count, factory) < 1) throw Error('no plugin in the file');
		const d = this.call(factory, L.factory.descriptor, factory, 0);
		const word = (p) => this.view().getUint32(p, true);
		this.descriptor = { features: [] };
		for (const k of ['id', 'name', 'vendor', 'version']) this.descriptor[k] = this.text(word(d + L.descriptor[k]));
		for (let p = word(d + L.descriptor.features); word(p); p += 4) this.descriptor.features.push(this.text(word(p)));
		this.plugin = this.call(factory, L.factory.create, factory, host, word(d + L.descriptor.id));
		if (!this.plugin || !this.do('init')) throw Error('the plugin did not start');
		this.ext = {};
		for (const n of ['params', 'state', 'latency', 'webview/3']) this.ext[n.split('/')[0]] = this.do('extension', this.string(`clap.${n}`));
	}

	// ---- memory. The buffer changes when the memory grows: never keep a view.
	view() { return new DataView(this.x.memory.buffer); }
	bytes(p, n) { return this.x.memory.buffer.slice(p, p + n); }
	alloc(n) {
		const p = this.x.malloc(n);
		if (!p) throw Error('out of memory');
		new Uint8Array(this.x.memory.buffer, p, n).fill(0);
		return p;
	}
	text(p) {
		const m = new Uint8Array(this.x.memory.buffer);
		let s = '';
		while (m[p]) s += String.fromCharCode(m[p++]);
		return s;
	}
	string(s) {
		const p = this.alloc(s.length + 1), m = new Uint8Array(this.x.memory.buffer);
		for (let i = 0; i < s.length; ++i) m[p + i] = s.charCodeAt(i);
		return p;
	}
	call(struct, offset, ...args) { return this.table.get(this.view().getUint32(struct + offset, true))(...args); }
	do(name, ...args) { return this.call(this.plugin, L.plugin[name], this.plugin, ...args); }

	// ---- main thread
	activate(sampleRate, maxFrames = 128, channels = 2) {
		this.maxFrames = maxFrames;
		this.channels = channels;
		const audio = (at) => {
			const p = this.alloc(L.audio.size), list = this.alloc(channels * 4), v = this.view();
			at.forEach((c, i) => v.setUint32(list + i * 4, c, true));
			v.setUint32(p + L.audio.data32, list, true);
			v.setUint32(p + L.audio.channels, channels, true);
			return p;
		};
		const buffers = () => Array.from({ length: channels }, () => this.alloc(maxFrames * 4));
		this.input = buffers();
		this.output = buffers();
		const i = audio(this.input), o = audio(this.output);
		this.transport = this.alloc(L.transport.size);
		const p = this.block = this.alloc(L.process.size), v = this.view(), set = (k, x) => v.setUint32(p + L.process[k], x, true);
		set('transport', this.transport); set('inputs', i); set('outputs', o); set('inputCount', 1); set('outputCount', 1);
		set('inEvents', this.inEvents); set('outEvents', this.outEvents);
		v.setUint32(this.transport, L.transport.size, true);
		v.setUint16(this.transport + 10, L.transport.type, true);
		this.steady = 0n;
		if (!this.do('activate', sampleRate, 1, maxFrames) || !this.do('start')) throw Error('activate failed');
		this.latency = this.ext.latency ? this.call(this.ext.latency, 0, this.plugin) : 0;
	}

	destroy() {
		if (this.block) { this.do('stop'); this.do('deactivate'); }
		this.do('destroy');
		this.plugin = 0;
	}

	params() {
		const list = [], p = this.alloc(L.param.size);
		if (!this.ext.params) return list;
		for (let i = 0, n = this.call(this.ext.params, 0, this.plugin); i < n; ++i) {
			this.call(this.ext.params, 4, this.plugin, i, p);
			const v = this.view(), o = L.param;
			list.push({ id: v.getUint32(p + o.id, true), name: this.text(p + o.name), min: v.getFloat64(p + o.min, true), max: v.getFloat64(p + o.max, true), initial: v.getFloat64(p + o.initial, true) });
		}
		return list;
	}
	getParam(id) {
		this.scratch ??= this.alloc(8);
		return this.call(this.ext.params, 8, this.plugin, id, this.scratch) ? this.view().getFloat64(this.scratch, true) : undefined;
	}
	/** time: frames into the next block. */
	setParam(id, value, time = 0) { this.pending.push({ id, value, time }); }

	saveState() {
		this.written = [];
		if (!this.call(this.ext.state, 0, this.plugin, this.outStream)) throw Error('saving failed');
		return this.#joined();
	}
	loadState(bytes) {
		this.toRead = bytes;
		return Boolean(this.call(this.ext.state, 4, this.plugin, this.inStream));
	}

	/** The plugin's page as bytes, or null when it has none. */
	page() {
		if (!this.ext.webview) return null;
		const uri = this.alloc(1024), mime = this.alloc(128);
		if (this.call(this.ext.webview, 0, this.plugin, uri, 1024) <= 0) return null;
		this.written = [];
		return this.call(this.ext.webview, 4, this.plugin, uri, mime, 128, this.outStream) ? { type: this.text(mime), bytes: this.#joined() } : null;
	}
	receive(buffer) {
		const p = this.x.malloc(buffer.byteLength);
		new Uint8Array(this.x.memory.buffer).set(new Uint8Array(buffer), p);
		const ok = this.call(this.ext.webview, 8, this.plugin, p, buffer.byteLength);
		this.x.free?.(p);
		return Boolean(ok);
	}
	/** What a host does between blocks. */
	idle() {
		if (this.wantsFlush && !this.block) { this.wantsFlush = false; this.#fillEvents(0); this.call(this.ext.params, 20, this.plugin, this.inEvents, this.outEvents); }
		if (this.wantsCallback) { this.wantsCallback = false; this.do('onMainThread'); }
	}

	// ---- audio thread
	/** input and output: one Float32Array per channel, at most maxFrames long. transport: {playing, recording, seconds, tempo} or null. */
	process(input, output, transport) {
		const frames = output[0].length;
		for (let c = 0; c < this.channels; ++c) {
			const to = new Float32Array(this.x.memory.buffer, this.input[c], frames), from = input?.[c] ?? input?.[0];
			if (from) to.set(from); else to.fill(0);
		}
		this.#fillEvents(frames);
		const v = this.view(), p = this.block;
		v.setBigInt64(p, this.steady, true);
		v.setUint32(p + L.process.frames, frames, true);
		v.setUint32(p + L.process.transport, transport ? this.transport : 0, true);
		if (transport) {
			const t = this.transport, o = L.transport;
			v.setUint32(t + o.flags, 1 | 4 | (transport.playing ? 16 : 0) | (transport.recording ? 32 : 0), true);
			v.setBigInt64(t + o.seconds, BigInt(Math.round((transport.seconds ?? 0) * 2 ** 31)), true);
			v.setFloat64(t + o.tempo, transport.tempo ?? 120, true);
		}
		const status = this.do('process', p);
		this.steady += BigInt(frames);
		this.wantsFlush = false;
		for (let c = 0; c < output.length; ++c)
			output[c].set(new Float32Array(this.x.memory.buffer, this.output[Math.min(c, this.channels - 1)], frames));
		return status !== 0;
	}

	#fillEvents(frames) {
		const events = this.pending.splice(0, MAX_EVENTS).sort((a, b) => a.time - b.time), v = this.view(), o = L.paramEvent;
		this.eventCount = events.length;
		events.forEach(({ id, value, time }, i) => {
			const e = this.events + i * o.size;
			v.setUint32(e, o.size, true);
			v.setUint32(e + 4, Math.max(0, Math.min(time, frames - 1)), true);
			v.setUint32(e + 8, o.type << 16, true);
			v.setUint32(e + 12, 0, true);
			v.setUint32(e + o.id, id, true);
			v.setUint32(e + 20, 0, true);
			v.setInt32(e + o.note, -1, true);
			v.setInt32(e + o.port, -1, true);
			v.setInt16(e + o.key, -1, true);
			v.setFloat64(e + o.value, value, true);
		});
	}
	#pushed(e) {
		const v = this.view(), o = L.paramEvent;
		if (v.getUint16(e + 10, true) === o.type && this.changed.length < 1000)
			this.changed.push({ id: v.getUint32(e + o.id, true), value: v.getFloat64(e + o.value, true) });
	}
	#joined() {
		const out = new Uint8Array(this.written.reduce((n, w) => n + w.length, 0));
		let at = 0;
		for (const w of this.written) { out.set(w, at); at += w.length; }
		this.written = [];
		return out;
	}
	/** The plugin has no files, clock or network. What the C library asks for gets an empty answer. */
	#wasi(module) {
		const own = {
			fd_write: (fd, iovs, n, out) => {
				const v = this.view(); let total = 0, s = '';
				for (let i = 0; i < n; ++i) {
					const p = v.getUint32(iovs + i * 8, true), len = v.getUint32(iovs + i * 8 + 4, true);
					for (const b of new Uint8Array(this.x.memory.buffer, p, len)) s += String.fromCharCode(b);
					total += len;
				}
				v.setUint32(out, total, true);
				this.hooks.log?.(s);
				return 0;
			},
			environ_sizes_get: (a, b) => { this.view().setUint32(a, 0, true); this.view().setUint32(b, 0, true); return 0; },
			environ_get: () => 0,
			proc_exit: (code) => { throw Error(`the plugin stopped with code ${code}`); },
		};
		const imports = {};
		for (const { module: m, name, kind } of WebAssembly.Module.imports(module)) {
			if (kind !== 'function' || m !== 'wasi_snapshot_preview1') throw Error(`unknown import ${m}.${name}`);
			(imports[m] ??= {})[name] = own[name] ?? (() => 52);   // ENOSYS
		}
		return imports;
	}
}
