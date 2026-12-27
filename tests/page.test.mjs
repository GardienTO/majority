// Les pages construites, dans une fausse page (jsdom), contre un vrai serveur
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, before, test } from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';
import WebSocket from 'ws';
import { jusqua, launchServer } from './helpers.mjs';

const racine = new URL('../public/', import.meta.url);
let s;
before(async () => {
	assert.ok(fs.existsSync(new URL('index.html', racine)), 'lancer d\'abord « npm run build »');
	s = await launchServer({ joueurs: 12, attente: 2500, question: 700, sursis: 10, battement: 10, resultat: 150, depart: 60 });
});
const ouvertes = [];
after(async () => {
	ouvertes.forEach(w => w.close());
	await s.fermer();
});

const vraiFetch = globalThis.fetch;
const vraiIntervalle = globalThis.setInterval, vraiDelai = globalThis.setTimeout;
let tour = 0;
async function page(adresse, j) {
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
after(() => {
	globalThis.fetch = vraiFetch;
	fs.rmSync(new URL(`../data/pages-test-${process.pid}/`, import.meta.url), { recursive: true, force: true });
});

test('accueil et bêtisier sans compte', async () => {
	const a = await page('');
	await jusqua(() => a.$('.connexion form'), 'formulaire');
	assert.equal(a.$('#nb').textContent, '12');
	const b = await page('bestof');
	await jusqua(() => b.$$('.bestof tr').length === 20, 'bêtisier');
	const n = b.$$('.bestof tr:first-child .cpt').map(e => +e.textContent);
	assert.ok(n[0] >= n[1] && n[1] >= n[2]);
	const c = await page('play');
	await jusqua(() => /Connectez-vous/.test(c.$('#jeu').textContent), 'invitation');
});

test('une partie jouée dans la page', async () => {
	globalThis.fetch = vraiFetch;
	const j = await s.joueur('page');
	const accueil = await page('', j);
	await jusqua(() => accueil.$('#entree a')?.onclick, 'bouton « Je joue ! »');
	accueil.$('#entree a').click();
	await jusqua(async () => (await vraiFetch(s.url, { headers: { cookie: j.cookie }, redirect: 'manual' })).status === 302, 'place prise');
	const p = await page('play', j);
	assert.equal(p.$('#status').textContent, 'Connexion au serveur en cours...');
	assert.equal(p.$('#bar').hidden, true);
	await jusqua(() => /Attente de \d+ joueurs/.test(p.$('#status').textContent), 'attente');
	assert.match(p.$('#status').textContent, /des moutons \(des robots\) prendront les places libres dans \d+s/);
	assert.equal(p.$('#wait').hidden, false);
	await jusqua(() => p.$('.question.interactive'), 'première question');
	assert.equal(p.$('#wait').hidden, true);
	assert.equal(p.$$('.players li').length, 12);
	assert.equal(p.$$('.players li.mouton').length, 11);
	assert.equal(p.$('#lifes').textContent, '2');
	p.$$('.answers button')[1].click();
	assert.ok(p.$$('.answers button')[1].classList.contains('mine'));
	await jusqua(() => p.$('#mdr').hidden === false, 'bouton MDR');
	p.$('#mdr').click();
	await jusqua(() => p.$('.players li.moi.mdr'), 'rire affiché');
	assert.equal(p.$('#mdr').textContent, 'MDR!');
	await jusqua(() => p.$('.answers .good') && p.$$('.count').length === 3, 'résultat');
	assert.equal(p.$$('.count').reduce((n, e) => n + +e.textContent, 0) >= 10, true);
	// On répond toujours au clavier, jusqu'à la fin
	let vu = '';
	await jusqua(() => {
		const q = p.$('.question.interactive .qid')?.textContent;
		if (q && q !== vu) {
			vu = q;
			p.w.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'a' }));
			assert.ok(p.$$('.answers button')[0].classList.contains('mine'));
		}
		return /La partie est terminée/.test(p.$('#status').textContent);
	}, 'fin de partie', 60000);
	assert.ok(p.$('#status a.button'));
	assert.deepEqual(p.erreurs, []);

	const st = await page('stats', j);
	await jusqua(() => st.$('.stats'), 'statistiques');
	assert.match(st.$('h1').textContent, /Statistiques de page/);
	assert.ok(st.$$('.stats th').some(e => e.textContent === 'Parties Jouées'));
	assert.match(st.$('.fiche').textContent, /Changer d'avatar/);
	assert.match(st.$('#moi').textContent, /page[\s\S]*Déconnexion/);
	// En quittant une partie : la page d'origine, sans la fiche
	const fin = await page(p.$('#status a.button').getAttribute('href'), j);
	await jusqua(() => fin.$('.stats'), 'statistiques de fin');
	assert.equal(fin.$('.fiche'), null);
	const r = await page('ranks', j);
	await jusqua(() => r.$('.ranks tr.moi'), 'classement');
});

test('forum et administration', async () => {
	globalThis.fetch = vraiFetch;
	const j = await s.joueur('bavarde'), chef = await s.joueur('chef');
	const { id } = await j.demander('api/forum/sujet', { titre: 'Mon <b>sujet</b>', texte: 'Salut @chef :) **gras** <script>x</script> {d6}' });
	const l = await page('forum');
	await jusqua(() => l.$$('.nicetable tbody tr').length === 2, 'liste des sujets');
	assert.equal(l.$('.treaded_false a.title').textContent, 'Mon <b>sujet</b>');
	const f = await page('forum?t=' + id, chef);
	await jusqua(() => f.$('.msg .contentforum'), 'message');
	const m = f.$('.msg .contentforum');
	assert.equal(m.querySelector('strong').textContent, 'gras');
	assert.equal(m.querySelector('script'), null);
	assert.equal(m.querySelector('a').textContent, '@chef');
	assert.match(m.querySelector('.roll').textContent, /^[1-6]$/);
	assert.ok(f.$('form textarea'));
	assert.deepEqual(f.erreurs, []);

	for (const onglet of ['tableau', 'joueurs', 'parties', 'moderation', 'betisier', 'rendezvous', 'annonce', 'reglages', 'journal']) {
		const a = await page('admin#' + onglet, chef);
		await jusqua(() => a.$('#tabs .current') && !/Chargement/.test(a.$('#admin').textContent), onglet);
		assert.equal(a.$('#admin > .erreur')?.textContent ?? '', '', onglet);
		if (onglet !== 'joueurs') continue;
		[...a.$$('.list a')].find(x => x.textContent === 'bavarde').click();
		await jusqua(() => a.$('.panel .head'), 'fiche');
		assert.match(a.$('.panel').textContent, /1 message/);
		assert.deepEqual(a.erreurs, []);
	}
});

test('page des rendez-vous', async () => {
	globalThis.fetch = vraiFetch;
	const j = await s.joueur('ponctuelle'), k = await s.joueur('flaneur');
	const jours = n => Math.floor(Date.now() / 60000) * 60000 + n * 86400000;
	await j.demander('api/rendez-vous/proposer', { date: jours(3), texte: '<b>Soirée</b>' });
	await k.demander('api/rendez-vous/proposer', { date: jours(1) });
	const p = await page('rendez-vous', k);
	await jusqua(() => p.$$('.rdv').length === 2, 'liste');
	assert.deepEqual(p.$$('h2').map(h => h.textContent), ['Mes rendez-vous', 'Les autres rendez-vous']);
	const agendas = p.$$('.agenda a').map(x => x.getAttribute('href'));
	assert.equal(agendas.filter(h => /^https:\/\/(calendar\.google|outlook\.live)\.com\//.test(h)).length, 2);
	assert.equal(agendas.filter(h => /^rendez-vous\/majority-\d+\.ics$/.test(h)).length, 2);
	// Chaque choix s'ouvre vraiment : le clic n'est pas annulé, et le menu se referme
	const doc = p.$('.agenda').ownerDocument, annules = [];
	const guetter = e => {
		annules.push(e.defaultPrevented);
		e.preventDefault();
	};
	doc.addEventListener('click', guetter);
	for (const a of p.$$('.agenda a')) {
		p.$('.agenda').open = true;
		a.click();
		assert.equal(p.$('.agenda').open, false);
	}
	doc.removeEventListener('click', guetter);
	assert.deepEqual(annules, [false, false, false, false]);
	assert.equal(p.$('.texte').textContent, '<b>Soirée</b>');
	assert.equal(p.$('.proposer'), null);
	[...p.$$('.gros')].at(-1).click();
	await jusqua(() => p.$$('.agenda').length === 2, 'inscription');
	assert.deepEqual(p.erreurs, []);
	const a = await page('');
	await jusqua(() => /Prochain rendez-vous : demain/.test(a.$('#rdv').textContent), 'ligne d\'accueil');
	const v = await page('rendez-vous');
	await jusqua(() => v.$$('.rdv').length === 2, 'visiteur');
	assert.ok(v.$$('.gros').every(e => e.textContent === 'Se connecter pour venir'));
});
