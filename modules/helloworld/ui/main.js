import { connect, drawParams } from '@webdaw/bridge';

const main = document.querySelector('main'), meter = document.createElement('meter');
let show;
const bridge = connect({
	onInit(info) {
		main.replaceChildren(Object.assign(document.createElement('h1'), { textContent: info.name }));
		show = drawParams(main, bridge);
		main.append(Object.assign(meter, { min: 0, max: 1, value: 0 }));
	},
	onParam: (p) => show?.(p),
	onMessage: (m) => { meter.value = new DataView(m).getFloat32(0, true); },
});
