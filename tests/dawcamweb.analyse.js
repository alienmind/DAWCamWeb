// In the page: reads the takes back, and says when the flash and the click are in each file.
import { ALL_FORMATS, AudioSample, AudioSampleSink, AudioSampleSource, BlobSource, BufferTarget, Input, Mp4OutputFormat, Output, VideoSampleSink } from 'mediabunny';

async function clicks(track) {
	const found = []; let quiet = 1, frames = 0, last = 0;
	for await (const s of new AudioSampleSink(track).samples()) {
		const data = new Float32Array(s.numberOfFrames);
		s.copyTo(data, { planeIndex: 0, format: 'f32-planar' });
		for (let i = 0; i < data.length; ++i) {
			if (Math.abs(data[i]) > 0.25) { if (quiet > 0.3) found.push(s.timestamp + i / s.sampleRate); quiet = 0; } else quiet += 1 / s.sampleRate;
		}
		frames += data.length; last = s.timestamp + s.duration;
		s.close();
	}
	return { found, frames, last };
}
async function flashes(track) {
	const c = new OffscreenCanvas(16, 9), g = c.getContext('2d', { willReadFrequently: true });
	const found = [], times = [], corner = new Set(); let on = false;
	for await (const s of new VideoSampleSink(track).samples()) {
		const f = s.toVideoFrame();
		g.drawImage(f, 0, 0, 16, 9);
		f.close();
		const d = g.getImageData(0, 0, 16, 9).data;
		let white = 0;
		for (let i = 0; i < d.length; i += 4) white += d[i] > 200 && d[i + 1] > 200 && d[i + 2] > 200;
		if (white > 100 && !on) found.push(s.timestamp);
		on = white > 100;
		// Bottom right, where the camera is in a file of both.
		corner.add([6, 7].flatMap((y) => [12, 13, 14].map((x) => d.slice((y * 16 + x) * 4, (y * 16 + x) * 4 + 3).join())).join());
		times.push(s.timestamp);
		s.close();
	}
	return { found, times, corner: corner.size };
}
const open = async (name, folder) => {
	let from = await navigator.storage.getDirectory();
	if (folder) from = await from.getDirectoryHandle(folder);
	const file = await (await from.getFileHandle(name)).getFile();
	return { file, input: new Input({ formats: ALL_FORMATS, source: new BlobSource(file) }) };
};
/** The picture at a time, as PNG in base64. */
window.still = async (name, time) => {
	const { input } = await open(name), s = await new VideoSampleSink(await input.getPrimaryVideoTrack()).getSample(time);
	const c = document.createElement('canvas');
	c.width = s.displayWidth; c.height = s.displayHeight;
	const f = s.toVideoFrame();
	c.getContext('2d').drawImage(f, 0, 0);
	f.close(); s.close();
	return c.toDataURL('image/png').split(',')[1];
};
window.analyse = async (name, folder) => {
	const { file, input } = await open(name, folder);
	const v = await input.getPrimaryVideoTrack(), a = await input.getPrimaryAudioTrack();
	const f = v && await flashes(v), c = await clicks(a);
	const gaps = f ? f.times.slice(1).map((t, i) => t - f.times[i]) : [];
	return { name, bytes: file.size, video: v && { codec: v.codec, width: v.displayWidth, height: v.displayHeight, frames: f.times.length, first: f.times[0], last: f.times.at(-1), longestGap: Math.max(...gaps), flashes: f.found, cornerColours: f.corner },
		audio: { codec: a.codec, rate: a.sampleRate, last: c.last, clicks: c.found } };
};
// A click at exactly 1 s through the same encoder: what the codec itself moves.
window.codecDelay = async () => {
	const rate = 48000, target = new BufferTarget(), output = new Output({ format: new Mp4OutputFormat(), target }), source = new AudioSampleSource({ codec: 'aac', bitrate: 192000 });
	output.addAudioTrack(source);
	await output.start();
	const data = new Float32Array(rate * 2 * 2);
	for (let i = 0; i < 480; ++i) data[(rate + i) * 2] = data[(rate + i) * 2 + 1] = 0.8 * Math.sin(i / 48000 * 2 * Math.PI * 1000);
	const s = new AudioSample({ data, format: 'f32', numberOfChannels: 2, sampleRate: rate, timestamp: 0 });
	await source.add(s); s.close();
	await output.finalize();
	const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(new Blob([target.buffer])) });
	return (await clicks(await input.getPrimaryAudioTrack())).found[0] - 1;
};
