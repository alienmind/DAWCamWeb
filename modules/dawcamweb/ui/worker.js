// Everything between the pictures and the file, away from the page: a page that is busy or hidden does not stop a take.
// From the page: options, rate, source (a stream of VideoFrames), off, plugin (a message of plugin.cpp).
// To the page: status, recording, take.
import { Clock, Source, TakeFile, views } from './recorder.js';

const sources = { camera: null, screen: null }, clock = new Clock();
const options = { oneFile: true, corner: 3, size: 25, earlier: 0 };
let sampleRate = 48000, take = null;
const status = (text, bad = false) => postMessage({ type: 'status', text, bad });

function begin(number, position) {
	const d = new Date(), two = (n) => String(n).padStart(2, '0');
	const base = `dawcamweb_${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}_${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}_${number}`;
	const pictures = views(sources, options);
	take = { number, position, files: pictures.map((v) => new TakeFile(`${base}_${v?.kind ?? 'audio'}.mp4`, v, { sampleRate, from: position, clock, options })) };
	postMessage({ type: 'recording', on: true });
	status(pictures[0] ? 'Recording' : 'Recording the sound only: no camera and no screen is on');
}
async function finish({ files, position }, end, keep) {
	postMessage({ type: 'recording', on: false });
	status(keep ? 'Saving...' : 'Too short, not kept');
	for (const file of files) {
		try {
			const size = await file.close(end, keep);
			if (size) postMessage({ type: 'take', name: file.name, size, seconds: (end - position) / sampleRate, frames: file.frames, refused: file.refused, holes: file.holes });
		} catch (e) { status(`${file.name}: ${e.message}`, true); }
	}
}
function plugin(m) {
	const d = new DataView(m), kind = d.getUint32(0, true), number = d.getUint32(4, true), now = d.getFloat64(8, true), value = d.getFloat64(16, true);
	clock.see(now / sampleRate * 1000);
	if (kind === 1) begin(number, now);
	else if (take?.number !== number) return;
	else if (kind === 2) for (const f of take.files) f.sound(new Float32Array(m, 24), value);
	else if (kind === 3) { const t = take; take = null; finish(t, now, value === 1); }
}
onmessage = ({ data: m }) => {
	if (m.type === 'options') Object.assign(options, m.options);
	else if (m.type === 'rate') sampleRate = m.sampleRate;
	else if (m.type === 'off') sources[m.kind] = null;
	else if (m.type === 'source') sources[m.kind] = new Source(m.kind, m.readable, m.size, (s) => take?.files.forEach((f) => f.picture(s)));
	else if (m.type === 'plugin') plugin(m.data);
};
