// A take: one MP4 with H.264 and the take's sound, written to the browser's own file system while it runs. Runs in the worker.
// The sound's clock is the only one in a file: a picture is placed where the sound was when it was made.
import { AudioSample, AudioSampleSource, Mp4OutputFormat, Output, StreamTarget, VideoSample, VideoSampleSource, canEncodeAudio } from 'mediabunny';

/** Two clocks and messages that arrive late: the smallest delay seen is the nearest to none. Times in ms. */
export class Clock {
	// The last 10 to 20 s only: the two clocks do not run at quite the same speed.
	#old = Infinity; #new = Infinity; #turn = 0;
	get delay() { return Math.min(this.#old, this.#new); }
	see(theirs, now = performance.now()) {
		const delay = now - theirs;
		// Their clock stood still: a host stops the sound card while nothing plays. What was seen before counts no more.
		if (delay > this.delay + 500) { this.#old = this.#new = Infinity; this.#turn = now + 10000; }
		if (now > this.#turn) { this.#old = this.#new; this.#new = Infinity; this.#turn = now + 10000; }
		this.#new = Math.min(this.#new, delay);
	}
	ours(theirs) { return theirs + this.delay; }
	theirs(ours) { return ours - this.delay; }
}

/** The pictures of a camera or a screen: always the last one, and a call for each. */
export class Source {
	constructor(kind, readable, size, onPicture) {
		Object.assign(this, { kind, asked: size, clock: new Clock() });
		this.#read(readable.getReader(), onPicture).catch(() => {}).finally(() => { this.last?.frame.close(); this.last = null; });
	}
	/** Of the picture itself: a shared tab says 800x600 before its first picture and then sends 800x360. */
	get size() { return this.last ? { width: this.last.frame.displayWidth, height: this.last.frame.displayHeight } : this.asked; }
	async #read(reader, onPicture) {
		for (;;) {
			const { value: frame, done } = await reader.read();
			if (done) return;
			this.clock.see(frame.timestamp / 1000);
			this.last?.frame.close();
			this.last = { frame, at: this.clock.ours(frame.timestamp / 1000) };
			onPicture(this);
		}
	}
}

/** Even numbers, for H.264, and no larger than Full HD: text stays readable and the encoder does not slow the music down. */
export function fit({ width, height }, maxWidth = 1920, maxHeight = 1080) {
	const scale = Math.min(1, maxWidth / width, maxHeight / height);
	return { width: Math.max(2, Math.round(width * scale / 2) * 2), height: Math.max(2, Math.round(height * scale / 2) * 2) };
}
/** Where a picture goes in a box so that all of it is seen. */
export function inside(picture, box) {
	const scale = Math.min(box.width / picture.width, box.height / picture.height), width = picture.width * scale, height = picture.height * scale;
	return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height };
}
/** The camera's place over the screen. corner: 0 top left, 1 top right, 2 bottom left, 3 bottom right. size: per cent of the width. */
export function cornerBox(camera, canvas, corner, size) {
	const margin = Math.round(canvas.width * 0.015), scale = Math.min(canvas.width * size / 100 / camera.width, (canvas.height - 2 * margin) / camera.height);
	const width = camera.width * scale, height = camera.height * scale;
	return { x: corner & 1 ? canvas.width - width - margin : margin, y: corner & 2 ? canvas.height - height - margin : margin, width, height };
}

/** One source as it is. */
class Single {
	// The source stops when too many of its own pictures are kept.
	hold = 4;
	constructor(source) { this.source = source; this.kind = source.kind; this.size = source.size; this.gap = 0; }
	accepts(source) { return source === this.source; }
	draw() { return this.source.last?.frame.clone(); }
}

/** The screen with the camera in a corner, or the one of them that is on. Either may come and go during the take. */
class Scene {
	kind = 'jam';
	// Two sources at 30 pictures a second give up to 60 calls: at most about 30 are drawn.
	gap = 0.028;
	hold = 20;
	constructor(sources, options) {
		this.sources = sources;
		this.options = options;
		this.size = fit((sources.screen ?? sources.camera).size);
		this.canvas = new OffscreenCanvas(this.size.width, this.size.height);
		this.g = this.canvas.getContext('2d', { alpha: false });
	}
	accepts(source) { return source === this.sources[source.kind]; }
	draw() {
		const { g, canvas } = this, camera = this.sources.camera?.last?.frame, screen = this.sources.screen?.last?.frame;
		if (!camera && !screen) return undefined;
		const size = (f) => ({ width: f.displayWidth, height: f.displayHeight });
		const put = (f, b) => g.drawImage(f, b.x, b.y, b.width, b.height);
		g.fillStyle = '#000';
		g.fillRect(0, 0, canvas.width, canvas.height);
		put(screen ?? camera, inside(size(screen ?? camera), { x: 0, y: 0, width: canvas.width, height: canvas.height }));
		if (screen && camera) {
			const box = cornerBox(size(camera), canvas, this.options.corner, this.options.size);
			put(camera, box);
			g.strokeStyle = '#262d38';
			g.lineWidth = 2;
			g.strokeRect(box.x, box.y, box.width, box.height);
		}
		return new VideoFrame(canvas, { timestamp: 0 });
	}
}

/** The files of a take: one of both pictures, or one for each. No picture: the sound alone. */
export function views(sources, options) {
	const on = Object.values(sources).filter(Boolean);
	if (!on.length) return [null];
	return options.oneFile ? [new Scene(sources, options)] : on.map((s) => new Single(s));
}

export class TakeFile {
	/** view: from views(). from: the sound's position at the start, in frames. clock: the sound's. */
	constructor(name, view, { sampleRate, from, clock, options }) {
		Object.assign(this, { name, view, sampleRate, from, clock, options, next: from, frames: 0, refused: 0, holes: 0, waiting: 0, lastTime: -1, held: [] });
		// Not yet ready to write: what comes meanwhile waits in the queue.
		this.queue = this.#start();
		this.queue.catch((e) => { this.error ??= e; });
		// The picture that is there when the take begins is its first one.
		if (view) { this.#take(0); this.#release(0); }
	}
	async #start() {
		const folder = await navigator.storage.getDirectory();
		this.handle = await folder.getFileHandle(this.name, { create: true });
		this.output = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target: new StreamTarget(await this.handle.createWritable(), { chunked: true }) });
		if (this.view) {
			const { width, height } = this.view.size;
			this.video = new VideoSampleSource({ codec: 'avc', bitrate: Math.min(40e6, Math.max(2e6, width * height * 3)), keyFrameInterval: 2, sizeChangeBehavior: 'contain', latencyMode: 'realtime' });
			this.output.addVideoTrack(this.video);
		}
		const codec = await canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: this.sampleRate, bitrate: 192000 }) ? 'aac' : 'opus';
		this.audio = new AudioSampleSource({ codec, bitrate: 192000 });
		this.output.addAudioTrack(this.audio);
		await this.output.start();
	}
	#then(work) {
		this.queue = this.queue.then(work);
		this.queue.catch((e) => { this.error ??= e; });
	}

	picture(source) {
		if (!this.view?.accepts(source)) return;
		const time = (this.clock.theirs(source.last.at - this.options.earlier) - this.from / this.sampleRate * 1000) / 1000;
		if (time <= 0 || time <= this.lastTime + this.view.gap) return;
		// The encoder is behind: a missing picture, never a growing queue. What was held comes to it at once.
		if (this.waiting > 8 + this.view.hold) { ++this.refused; return; }
		this.#take(time);
		if (this.held.length > this.view.hold) this.#encode(this.held.shift());
	}
	/** The end of a take is told late. A picture waits until the sound is there, or the file would go on after its end. */
	#take(time) {
		const frame = this.view.draw();
		if (!frame) return;
		this.lastTime = time;
		this.held.push({ frame, time });
	}
	#release(seconds) {
		while (this.held.length && this.held[0].time <= seconds) this.#encode(this.held.shift());
	}
	#encode({ frame, time }) {
		this.encoded = time;
		++this.waiting;
		this.#then(async () => {
			const sample = new VideoSample(frame, { timestamp: time });
			try { await this.video.add(sample); ++this.frames; } finally { sample.close(); frame.close(); --this.waiting; }
		});
	}
	/** position: the sound's position of the first frame. What did not arrive is silence, so the rest stays in its place. */
	sound(data, position) {
		const missing = position - this.next;
		if (missing > 0) { ++this.holes; this.#sound(new Float32Array(Math.min(missing, 60 * this.sampleRate) * 2), this.next); }
		this.#sound(data, position);
		this.next = position + data.length / 2;
		this.#release((this.next - this.from) / this.sampleRate);
	}
	#sound(data, position) {
		this.#then(async () => {
			const s = new AudioSample({ data, format: 'f32', numberOfChannels: 2, sampleRate: this.sampleRate, timestamp: (position - this.from) / this.sampleRate });
			try { await this.audio.add(s); } finally { s.close(); }
		});
	}

	/** Returns the size of the finished file, or 0 for a dropped take. */
	async close(position, keep) {
		const seconds = (position - this.from) / this.sampleRate;
		// A screen where nothing moves gives no pictures: hold the last one to the end.
		this.#release(seconds);
		for (const { frame } of this.held.splice(0)) frame.close();
		if (keep && this.view && seconds - (this.encoded ?? -1) > 0.1) { this.#take(seconds - 0.034); this.#release(seconds); }
		this.view = null;
		try {
			await this.queue;
			if (keep) await this.output.finalize(); else await this.output.cancel();
		} catch (e) { this.error ??= e; }
		if (keep && !this.error) return (await this.handle.getFile()).size;
		await (await navigator.storage.getDirectory()).removeEntry(this.name).catch(() => {});
		if (this.error) throw this.error;
		return 0;
	}
}
