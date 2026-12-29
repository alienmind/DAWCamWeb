// The page's side of the messages in core/clap_entry.cpp. Works in any host with the CLAP webview extension.
export function connect({ onInit, onParam, onMessage }) {
	const params = new Map();
	const post = (kind, body = new Uint8Array(0)) => {
		const m = new Uint8Array(4 + body.length);
		m[0] = kind.charCodeAt(0);
		m.set(body, 4);
		window.parent.postMessage(m.buffer, '*');
	};
	window.addEventListener('message', (e) => {
		if (e.source !== window.parent || !(e.data instanceof ArrayBuffer) || e.data.byteLength < 4) return;
		const kind = String.fromCharCode(new Uint8Array(e.data, 0, 1)[0]);
		if (kind === 'I') {
			const init = JSON.parse(new TextDecoder().decode(new Uint8Array(e.data, 4)));
			for (const p of init.params) params.set(p.id, p);
			onInit?.(init);
		} else if (kind === 'P') {
			const d = new DataView(e.data), p = params.get(d.getUint32(4, true));
			if (p) { p.value = d.getFloat64(8, true); onParam?.(p); }
		} else if (kind === 'M') onMessage?.(e.data.slice(4));
	});
	post('H');
	return {
		params,
		set(id, value) {
			const d = new DataView(new ArrayBuffer(12));
			d.setUint32(0, id, true);
			d.setFloat64(4, value, true);
			post('P', new Uint8Array(d.buffer));
			const p = params.get(id);
			if (p) p.value = value;
		},
		send: (bytes) => post('M', bytes),
	};
}

/** A plain row per parameter, for a first interface. Returns a function that shows a new value. */
export function drawParams(root, bridge) {
	const rows = new Map();
	for (const p of bridge.params.values()) {
		const label = document.createElement('label'), input = document.createElement('input'), out = document.createElement('output');
		const isSwitch = p.stepped && p.min === 0 && p.max === 1;
		input.type = isSwitch ? 'checkbox' : 'range';
		if (!isSwitch) Object.assign(input, { min: p.min, max: p.max, step: p.stepped ? 1 : (p.max - p.min) / 1000 });
		const show = () => {
			if (isSwitch) input.checked = p.value >= 0.5;
			else input.value = p.value;
			out.textContent = isSwitch ? (p.value >= 0.5 ? 'On' : 'Off') : `${p.value.toFixed(p.stepped ? 0 : 1)} ${p.unit}`;
		};
		input.addEventListener('input', () => { bridge.set(p.id, isSwitch ? Number(input.checked) : Number(input.value)); show(); });
		label.append(p.name, input, out);
		label.dataset.param = p.id;
		root.append(label);
		rows.set(p.id, show);
		show();
	}
	return (p) => rows.get(p.id)?.();
}
