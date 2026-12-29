// The finished takes: in this browser's storage until they are saved, or in a folder the user picked once.
const store = () => navigator.storage.getDirectory();
const ours = /^dawcamweb_.*\.mp4$/;

/** One value kept between visits. IndexedDB, because it is the only place that takes a folder's handle. */
function kept(mode, work) {
	return new Promise((done, fail) => {
		const open = indexedDB.open('dawcamweb', 1);
		open.onupgradeneeded = () => open.result.createObjectStore('kept');
		open.onerror = () => fail(open.error);
		open.onsuccess = () => {
			const r = work(open.result.transaction('kept', mode).objectStore('kept'));
			r.onsuccess = () => { done(r.result); open.result.close(); };
			r.onerror = () => fail(r.error);
		};
	});
}

export class Takes {
	/** folderButton: picks the folder, or asks again for the one of the last visit. status(text, bad). */
	constructor(list, folderButton, status) {
		Object.assign(this, { list, button: folderButton, status });
		folderButton.hidden = !('showDirectoryPicker' in window);
		folderButton.onclick = () => this.#pick().catch((e) => { if (e.name !== 'AbortError') status(`Folder: ${e.message}`, true); });
	}
	async open() {
		const folder = await kept('readonly', (s) => s.get('folder')).catch(() => undefined);
		this.last = folder;
		if (folder && await folder.queryPermission({ mode: 'readwrite' }) === 'granted') this.folder = folder;
		this.#label();
		for await (const [name, handle] of (await store()).entries())
			if (ours.test(name)) { const f = await handle.getFile(); if (f.size) this.#row(name, f); }
	}
	#label() { this.button.textContent = this.folder ? `Folder: ${this.folder.name}` : this.last ? `Use folder ${this.last.name}` : 'Save into a folder...'; }
	async #pick() {
		if (!this.folder && this.last && await this.last.requestPermission({ mode: 'readwrite' }) === 'granted') this.folder = this.last;
		else this.folder = this.last = await window.showDirectoryPicker({ id: 'dawcamweb', mode: 'readwrite' });
		this.#label();
		await kept('readwrite', (s) => s.put(this.folder, 'folder'));
	}

	async add(take) {
		const file = await (await (await store()).getFileHandle(take.name)).getFile();
		if (this.folder) {
			try {
				await file.stream().pipeTo(await (await this.folder.getFileHandle(take.name, { create: true })).createWritable());
				await (await store()).removeEntry(take.name);
				this.#row(take.name, null, take, `in ${this.folder.name}`);
				return this.status(`Saved in ${this.folder.name}`);
			} catch (e) { this.status(`${this.folder.name}: ${e.message}. The take is still in this browser.`, true); }
		} else this.status('Saved in this browser. Click a take to download it.');
		this.#row(take.name, file, take);
	}
	#row(name, file, take, where = '') {
		const row = document.createElement('li'), text = document.createElement(file ? 'a' : 'span');
		text.textContent = name;
		if (file) Object.assign(text, { href: URL.createObjectURL(file), download: name });
		const facts = [take && `${take.seconds.toFixed(1)} s`, `${((file?.size ?? take.size) / 1e6).toFixed(1)} MB`, where,
			take?.refused && `${take.refused} pictures left out`, take?.holes && `${take.holes} gaps in the sound`].filter(Boolean);
		row.append(text, ` ${facts.join(', ')} `);
		if (take) Object.assign(row.dataset, { name, seconds: take.seconds, frames: take.frames, refused: take.refused, holes: take.holes });
		if (file) {
			const remove = document.createElement('button');
			remove.textContent = 'Delete';
			// Two clicks, no dialog: a dialog would hold up a take that runs.
			remove.onclick = async () => {
				if (remove.textContent === 'Delete') { remove.textContent = 'Really delete?'; setTimeout(() => { remove.textContent = 'Delete'; }, 3000); return; }
				await (await store()).removeEntry(name);
				URL.revokeObjectURL(text.href);
				row.remove();
			};
			row.append(remove);
		}
		this.list.prepend(row);
	}
}
