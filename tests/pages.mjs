// Les pages construites, dans une fausse page (jsdom), contre un vrai serveur
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM, VirtualConsole } from 'jsdom';
import WebSocket from 'ws';

const racine = new URL('../public/', import.meta.url);
const ouvertes = [];
export const fermerPages = () => ouvertes.forEach(w => w.close());
export const vraiFetch = globalThis.fetch;
const vraiIntervalle = globalThis.setInterval, vraiDelai = globalThis.setTimeout;
let tour = 0;
export async function ouvrirPage(s, adresse, j) {
	assert.ok(fs.existsSync(new URL('index.html', racine)), 'lancer d\'abord « npm run build »');
	const nom = adresse.split(/[?#]/)[0] || 'index';
	const html = await (await vraiFetch(s.url + adresse, { headers: { cookie: j?.cookie ?? '' } })).text();
	const erreurs = [];
	const vc = new VirtualConsole();
	vc.on('jsdomError', e => /navigation|getContext/i.test(e.message) || erreurs.push(e));
	const dom = new JSDOM(html, { url: s.url + adresse, pretendToBeVisual: true, virtualConsole: vc });
	const w = dom.window;
	ouvertes.push(w);
	const faux = { createLinearGradient: () => ({ addColorStop() { } }), getImageData: (x, y, width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }) };
	const c = new Proxy(faux, { get: (o, k) => o[k] ?? (() => { }), set: (o, k, v) => (o[k] = v, true) });
	w.HTMLCanvasElement.prototype.getContext = () => c;
	const cookie = j?.cookie ?? '';
	class Ws extends WebSocket {
		constructor(u) { super(u, { headers: { cookie, origin: s.url.slice(0, -1) } }); }
	}
	// jsdom ne charge pas les images
	class Img {
		set src(v) { setTimeout(() => this.onload?.()); }
		addEventListener() { }
	}
	const globaux = {
		window: w, document: w.document, location: w.location, localStorage: w.localStorage, Image: Img, Path2D: class { }, WebSocket: Ws, devicePixelRatio: 1,
		addEventListener: w.addEventListener.bind(w), requestAnimationFrame: w.requestAnimationFrame.bind(w), cancelAnimationFrame: w.cancelAnimationFrame.bind(w),
		fetch: (u, o = {}) => vraiFetch(new URL(u, w.location.href), { ...o, headers: { ...o.headers, cookie } }),
	};
	for (const [k, v] of Object.entries(globaux)) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
	// Modules rechargés à chaque page : copie des fichiers construits
	const copie = new URL(`../data/pages-test-${process.pid}/${tour++}/`, import.meta.url);
	fs.cpSync(new URL('assets/', racine), copie, { recursive: true });
	fs.writeFileSync(new URL('package.json', copie), '{"type":"module"}');
	// Les horloges des pages ne retiennent pas le processus de test
	globalThis.setInterval = (...a) => vraiIntervalle(...a).unref();
	globalThis.setTimeout = (f, ms, ...a) => ms > 60000 ? vraiDelai(f, ms, ...a).unref() : vraiDelai(f, ms, ...a);
	const script = /src="\.\/assets\/([^"]+\.js)"/.exec(html)[1];
	assert.ok(script.startsWith(nom), script);
	await import(new URL(script, copie));
	return { d: w.document, w, erreurs, $: q => w.document.querySelector(q), $$: q => [...w.document.querySelectorAll(q)] };
}
