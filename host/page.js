// Opens a CLAP plugin (wasm32) in a page: an AudioNode, and its interface in a frame.
const ACCESS = { 'webdaw:camera': 'camera', 'webdaw:display-capture': 'display-capture' };

/** trusted: the plugin's page may use the camera and the screen, and it then shares this page's origin. Only for plugins of your own. */
export async function openPlugin(context, url, { container, trusted = false } = {}) {
	const answer = await fetch(url);
	if (!answer.ok) throw Error(`${url}: ${answer.status}`);
	const module = await WebAssembly.compile(await answer.arrayBuffer());
	await context.audioWorklet.addModule(new URL('./worklet.js', import.meta.url));
	const node = new AudioWorkletNode(context, 'webdaw-plugin', {
		numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit',
		processorOptions: { module },
	});
	const replies = new Map(), values = new Map();
	let frame, number = 0, ready;
	const info = await new Promise((done, fail) => {
		node.onprocessorerror = () => fail(Error('the plugin did not load, or stopped'));
		node.port.onmessage = ({ data: d }) => {
			if (d.ready) done(d.ready);
			else if (d.webview) frame?.contentWindow?.postMessage(d.webview, '*', [d.webview]);
			else if (d.reply) { replies.get(d.reply)?.(d.value); replies.delete(d.reply); }
			else if (d.changed) for (const c of d.changed) values.set(c.id, c.value);
			else if (d.log) console.warn(`${ready?.name ?? url}: ${d.log}`);
		};
	});
	ready = info;
	const ask = (message, key) => new Promise((done) => { replies.set(++number, done); node.port.postMessage({ ...message, [key]: number }); });

	const listen = (e) => {
		if (frame && e.source === frame.contentWindow && (e.data instanceof ArrayBuffer || ArrayBuffer.isView(e.data)))
			node.port.postMessage({ webview: e.data instanceof ArrayBuffer ? e.data : e.data.slice().buffer });
	};
	if (info.page && container) {
		window.addEventListener('message', listen);
		frame = document.createElement('iframe');
		const access = trusted ? info.features.map((f) => ACCESS[f]).filter(Boolean) : [];
		// A browser gives a frame without an origin no camera. So access means the same origin, and that is a matter of trust.
		frame.sandbox = access.length ? 'allow-scripts allow-same-origin allow-downloads' : 'allow-scripts';
		frame.allow = access.join('; ');
		frame.title = info.name;
		frame.srcdoc = new TextDecoder().decode(info.page);
		container.append(frame);
	}
	return {
		info, node, frame, values,
		setParam: (id, value) => node.port.postMessage({ param: { id, value } }),
		setTransport: (transport) => node.port.postMessage({ transport }),
		save: () => ask({}, 'save'),
		load: (state) => ask({ state }, 'load'),
		close() { window.removeEventListener('message', listen); node.disconnect(); node.port.postMessage({ destroy: true }); frame?.remove(); },
	};
}
