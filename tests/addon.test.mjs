// Addon : quand prévenir, ce que le site lui dit, et sa fabrication
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { aPrevoir, trier } from '../addon/rappels.js';
import { db, launchServer } from './helpers.mjs';

const MIN = 60000, H = 60 * MIN;
let s;
before(async () => { s = await launchServer({}); });
after(() => s.fermer());

test('rappels : une fois chacun, à l\'heure, et jamais trop tard', () => {
	const t = Date.UTC(2027, 0, 5, 20), r = (id, debut, x) => ({ id, debut: new Date(debut).toISOString(), etat: 'fixe', moi: true, ...x });
	const voir = (l, avance = 0, dits = {}) => aPrevoir(l, avance, dits, t).map(x => [x.cle, (x.quand - t) / MIN]);
	assert.deepEqual(voir([r(1, t + H)]), [['salle:1', 55]]);
	assert.deepEqual(voir([r(1, t + H)], 15), [['rappel:1', 45], ['salle:1', 55]]);
	assert.deepEqual(voir([r(1, t + H, { moi: false })], 15), []);
	// Ordinateur réveillé après l'ouverture : prévenu tout de suite, sans le rappel devenu inutile
	assert.deepEqual(voir([r(1, t + 2 * MIN)], 60), [['salle:1', -3]]);
	assert.deepEqual(voir([r(1, t - 2 * MIN)], 60), []);
	assert.deepEqual(voir([r(1, t + 2 * MIN)], 0, { 'salle:1': t }), []);
	assert.deepEqual(voir([r(1, t + H, { etat: 'annule' })], 15), [['annule:1', 0]]);
	assert.deepEqual(trier({ a: t - 91 * 24 * H, b: t }, t), { b: t });
});

test('lecture par l\'addon : l\'essentiel, sans effacer la pastille', async () => {
	const a = await s.joueur('alice'), b = await s.joueur('bob'), lire = async j => (await j.demander('api/rendez-vous'));
	const { id } = await a.demander('api/rendez-vous/proposer', { date: Math.floor(Date.now() / MIN) * MIN + 2 * H, texte: 'Ce soir' });
	const pastille = async () => /class="pastille"/.test((await b.demander('ranks')).texte);
	let d = await lire(b);
	assert.equal(d.moi, 'bob');
	assert.deepEqual(d.rendezvous.map(({ debut, ...r }) => r), [{ id, texte: 'Ce soir', etat: 'fixe', moi: false, inscrits: 1, ouvert: false }]);
	assert.equal(await pastille(), true);
	const visiteur = await (await fetch(s.url + 'api/rendez-vous')).json();
	assert.deepEqual([visiteur.moi, visiteur.rendezvous.length, visiteur.rendezvous[0].moi], [null, 1, false]);
	await b.demander('api/rendez-vous/venir', { id, oui: true });
	await db.exec('UPDATE rendezvous SET debut = $1 WHERE id = $2', new Date(Date.now() + 4 * MIN), id);
	d = await lire(b);
	assert.deepEqual([d.rendezvous[0].moi, d.rendezvous[0].ouvert], [true, true]);
	await a.demander('api/rendez-vous/annuler', { id });
	assert.equal((await lire(b)).rendezvous[0].etat, 'annule');
	assert.equal((await visiteurs()).length, 0);
});
const visiteurs = async () => (await (await fetch(s.url + 'api/rendez-vous')).json()).rendezvous;
