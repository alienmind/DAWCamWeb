// The plugin on the page's audio thread.
import { ClapHost } from './clap-host.js';

registerProcessor('webdaw-plugin', class extends AudioWorkletProcessor {
	constructor({ processorOptions: { module } }) {
		super();
		// Compiled by the page: compiling here would stop the sound of everything else for that long.
		this.host = new ClapHost(module, {
			send: (m) => { this.port.postMessage({ webview: m }, [m]); return true; },
			log: (text) => this.port.postMessage({ log: text }),
		});
		this.transport = { playing: false, recording: false, seconds: 0, tempo: 120 };
		this.host.activate(sampleRate, 128);
		this.alive = true;
		this.port.onmessage = ({ data: d }) => {
			if (d.webview) this.host.receive(d.webview);
			else if (d.param) this.host.setParam(d.param.id, d.param.value);
			else if (d.transport) Object.assign(this.transport, d.transport);
			else if (d.save) this.port.postMessage({ reply: d.save, value: this.host.saveState() });
			else if (d.load) this.port.postMessage({ reply: d.load, value: this.host.loadState(d.state) });
			else if (d.destroy) { this.alive = false; this.host.destroy(); }
		};
		const page = this.host.page();
		this.port.postMessage({ ready: { ...this.host.descriptor, latency: this.host.latency, params: this.host.params(), page: page?.bytes ?? null } });
	}

	process([input], [output]) {
		if (!this.alive) return false;
		if (this.broken) return this.#dry(input, output);
		const t = this.transport;
		try {
			if (!this.host.process(input.length ? input : null, output, t)) throw Error('process failed');
		} catch (e) {
			// A plugin that breaks is taken out: the sound goes on without it.
			this.broken = true;
			this.port.postMessage({ log: String(e?.message ?? e) });
			return this.#dry(input, output);
		}
		if (t.playing) t.seconds += output[0].length / sampleRate;
		this.host.idle();
		if (this.host.changed.length) this.port.postMessage({ changed: this.host.changed.splice(0) });
		return true;
	}
	#dry(input, output) {
		output.forEach((to, c) => { const from = input[c] ?? input[0]; if (from) to.set(from); else to.fill(0); });
		return true;
	}
});
