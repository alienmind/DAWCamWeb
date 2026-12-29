// Hello World in Chrome: its gain, its state, and its page, which is trusted with nothing.
export default async function ({ page, check }) {
	await page.load('helloworld');
	const level = await page.run(`
		const { context, plugin } = webdaw, meter = new AnalyserNode(context, { fftSize: 2048 });
		plugin.node.connect(meter);
		const src = new ConstantSourceNode(context, { offset: 0.25 }); src.connect(plugin.node); src.start();
		const read = async () => { await new Promise((r) => setTimeout(r, 400)); const d = new Float32Array(2048); meter.getFloatTimeDomainData(d); return d[2047]; };
		const a = await read(); const state = await plugin.save();
		plugin.setParam(1, -12); const b = await read();
		await plugin.load(state); const c = await read();
		src.stop(); return { a, b, c, sandbox: plugin.frame.sandbox.value };`);
	check(Math.abs(level.a - 0.25) < 1e-6 && Math.abs(level.b - 0.25 * 10 ** (-12 / 20)) < 1e-4 && Math.abs(level.c - 0.25) < 1e-6, `gain and state in the page: ${JSON.stringify(level)}`);
	check(level.sandbox === 'allow-scripts', 'its page is shut off from the host page');
}
