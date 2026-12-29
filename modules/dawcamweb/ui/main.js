// DAWCamWeb's page: turns the camera and the screen on, shows them as they will be in the file, and lists the takes. worker.js records.
import { connect } from '@webdaw/bridge';
import workerText from '@webdaw/worker';
import { Takes } from './takes.js';

const REC = 1, AUTO = 2, FOLLOW = 3, ONE_FILE = 4, CORNER = 5, SIZE = 6, EARLIER = 7;
const $ = (id) => document.getElementById(id);
const streams = { camera: null, screen: null };
let recording = false;
const status = (text, bad = false) => { $('status').textContent = text; $('status').classList.toggle('bad', bad); };
const worker = new Worker(URL.createObjectURL(new Blob([workerText], { type: 'text/javascript' })));
const takes = new Takes($('takes'), $('folder'), status);
takes.open().catch((e) => status(`Takes: ${e.message}`, true));

const ask = {
	camera: () => navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } }),
	// Chrome leaves the page's own tab out of the list unless asked, and that can be the tab with the song.
	screen: () => navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 30 } }, audio: false, selfBrowserSurface: 'include', surfaceSwitching: 'include' }),
};
async function toggle(kind) {
	if (streams[kind]) { streams[kind].getTracks().forEach((t) => t.stop()); set(kind, null); return; }
	try {
		const stream = await ask[kind](), track = stream.getVideoTracks()[0];
		track.addEventListener('ended', () => { if (streams[kind] === stream) set(kind, null); });
		const { width = 1280, height = 720 } = track.getSettings(), { readable } = new MediaStreamTrackProcessor({ track });
		worker.postMessage({ type: 'source', kind, readable, size: { width, height } }, [readable]);
		set(kind, stream);
		if (!recording) status('Ready');
	} catch (e) { status(`${kind}: ${e.message}`, true); }
}
function set(kind, stream) {
	streams[kind] = stream;
	if (!stream) worker.postMessage({ type: 'off', kind });
	$(`${kind}-view`).srcObject = stream;
	$(kind).ariaPressed = String(Boolean(stream));
	$('views').classList.toggle(`has-${kind}`, Boolean(stream));
}
for (const kind of ['camera', 'screen']) $(kind).onclick = () => toggle(kind);

const value = (id) => bridge.params.get(id).value;
const controls = new Map([[REC, $('rec')], [AUTO, $('auto')], [FOLLOW, $('follow')], [ONE_FILE, $('one-file')], [CORNER, $('corner')], [SIZE, $('size')], [EARLIER, $('earlier')]]);
/** The controls and the picture as the parameters say. */
function show() {
	for (const [id, c] of controls) {
		if (id === REC) c.ariaPressed = String(value(id) >= 0.5);
		else if (c.type === 'checkbox') c.checked = value(id) >= 0.5;
		else c.value = value(id);
	}
	$('size-text').textContent = `${value(SIZE)} %`;
	$('views').classList.toggle('one', value(ONE_FILE) >= 0.5);
	$('views').dataset.corner = value(CORNER);
	$('views').style.setProperty('--size', `${value(SIZE)}%`);
	worker.postMessage({ type: 'options', options: { oneFile: value(ONE_FILE) >= 0.5, corner: value(CORNER), size: value(SIZE), earlier: value(EARLIER) } });
}
for (const [id, c] of controls) {
	const change = (v) => { bridge.set(id, v); show(); };
	if (id === REC) c.onclick = () => change(value(REC) >= 0.5 ? 0 : 1);
	else c.oninput = () => { const v = c.type === 'checkbox' ? Number(c.checked) : Number(c.value); if (c.value !== '' && Number.isFinite(v)) change(v); };
}

worker.onerror = (e) => status(`The recorder stopped: ${e.message}`, true);
worker.onmessage = ({ data: m }) => {
	if (m.type === 'status') status(m.text, m.bad);
	else if (m.type === 'take') takes.add(m).catch((e) => status(`${m.name}: ${e.message}`, true));
	else if (m.type === 'recording') { recording = m.on; document.body.classList.toggle('recording', recording); }
};
const bridge = connect({
	onInit(info) { worker.postMessage({ type: 'rate', sampleRate: info.sampleRate }); $('controls').disabled = false; show(); },
	onParam: show,
	onMessage: (m) => worker.postMessage({ type: 'plugin', data: m }, [m]),
});
// Closing the page ends the take without a file.
window.addEventListener('beforeunload', (e) => { if (recording) e.preventDefault(); });
if (!('MediaStreamTrackProcessor' in window)) status('This browser cannot read camera pictures yet. Use Chrome or Edge.', true);
