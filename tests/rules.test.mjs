import assert from 'node:assert/strict';
import { FORMES, forme, majuscule, origines } from '../server/game/draws.mjs';
import { test } from 'node:test';
import { recompenses } from '../src/js/common/objectifs.js';
import { compteurs, depouiller, gagnants, statRire } from '../server/game/rules.mjs';
import { choisir } from '../server/game/moutons.mjs';
import { melanger } from '../src/js/jeu/melange.js';
import { NOMS_SONS, reglageSon, synthese } from '../src/js/jeu/sons.js';

const salle = (...n) => Object.fromEntries(n.flatMap((k, rep) => Array.from({ length: k }, (_, i) => [rep + '-' + i, rep])));

test('la majorité l\'emporte, à égalité toutes les réponses de tête sont bonnes', () => {
	assert.deepEqual(depouiller(salle(3, 1, 0)), { comptes: [3, 1, 0], bonnes: [0] });
	assert.deepEqual(depouiller(salle(2, 1, 2)).bonnes, [0, 2]);
	assert.deepEqual(depouiller({ a: null, b: null }).bonnes, []);
});

test('compteurs d\'une question', () => {
	const c = (rep, votes, enJeu, total = 50) => compteurs(rep, depouiller(votes), enJeu, total);
	assert.deepEqual(c(null, salle(3, 1), 5), []);
	assert.deepEqual(c(0, salle(3, 1), 4), ['good']);
	assert.deepEqual(c(1, salle(3, 1), 4), ['bad']);
	assert.deepEqual(c(0, salle(2, 2), 4), ['good', 'eq']);
	assert.deepEqual(c(0, salle(10), 10), ['good', 'unani1']);
	assert.deepEqual(c(0, salle(10), 11), ['good'], 'un joueur n\'a pas répondu');
	assert.deepEqual(c(0, salle(25), 25), ['good', 'unani2']);
	assert.deepEqual(c(0, salle(50), 50), ['good', 'unani3']);
	assert.deepEqual(c(1, salle(10, 1), 11), ['bad', 'ten']);
	assert.deepEqual(c(1, salle(10, 1, 1), 12), ['bad']);
	assert.deepEqual(c(1, salle(20, 1), 21), ['bad', 'twenty']);
	assert.deepEqual(c(1, salle(49, 1), 50), ['bad', 'alone']);
	assert.deepEqual([1, 2, 4, 5].map(statRire), ['mdr1', 'mdr2', 'mdr2', 'mdr3']);
});

test('fin de partie', () => {
	const j = (vies, avant = vies, rep = 0) => ({ vies, avant, rep });
	assert.equal(gagnants([j(1), j(1), j(2)], 2), null);
	assert.equal(gagnants([j(1), j(3), j(0)], 2).length, 2);
	// Tous éliminés ensemble : ceux qui avaient répondu gagnent
	assert.equal(gagnants([j(0, 1, 1), j(0, 1, 2), j(0, 1, null), j(0, 0, null)], 2).length, 2);
	assert.equal(gagnants([j(0, 1, null), j(0, 1, null), j(0, 1, null)], 2).length, 0);
});

test('chaque joueur a son ordre de réponses, toujours le même', () => {
	const vus = new Set();
	for (let g = 1; g < 60; g++) {
		const o = melanger(g, 3);
		assert.deepEqual([...o].sort(), [0, 1, 2]);
		assert.deepEqual(o, melanger(g, 3));
		vus.add(o.join());
	}
	assert.ok(vus.size >= 5);
});

test('les moutons suivent leurs penchants', () => {
	const n = [0, 0, 0];
	for (let i = 0; i < 3000; i++) n[choisir([0.8, 0.15, 0.05], [0, 0, 0])]++;
	assert.ok(n[0] > n[1] && n[1] > n[2]);
});

test('les sons d\'origine donnent un signal', () => {
	for (const nom of NOMS_SONS) {
		const s = synthese(reglageSon(nom));
		assert.ok(s.length > 1000 && s.length < 44100 * 3, nom + ' : ' + s.length);
		assert.ok(s.every(Number.isFinite), nom);
		assert.ok(Math.max(...s.map(Math.abs)) > 0.01, nom + ' est muet');
	}
});

test('trophées et titres', () => {
	assert.deepEqual(recompenses({}), { icones: [], titres: [] });
	const r = recompenses({ wins: 100, good: 500, plays: 199 });
	assert.deepEqual(r.icones.map(i => i.image), ['bronze', 'gold']);
	assert.deepEqual(r.titres, [{ texte: 'majoritaire', avant: false }]);
});

test('forme des questions et origine des réponses', () => {
	const formes = { 'Qui a écrit "Le Horla" ?': 'personne', 'Quel dieu grec est le frère de Zeus ?': 'personne', 'Dans quel pays se trouve Milan ?': 'lieu', 'De quelle couleur est le rubis ?': 'couleur',
		'Comment appelle-t-on le fruit du hêtre ?': 'comment', 'Quelle lettre symbolise l\'ampère ?': 'quelle', 'Quel objet figure sur le drapeau du Brésil ?': 'quel', 'Que signifie le S dans "SNCF" ?': 'que' };
	for (const [q, f] of Object.entries(formes)) assert.equal(forme(q), f, q);
	const n = 6000, l = Array.from({ length: n }, () => origines('comment')).flat();
	const part = l.filter(f => f === 'comment').length / l.length;
	assert.ok(part > 0.58 && part < 0.68, part);
	for (const f of FORMES) assert.ok(origines(f).every(x => x === null || FORMES.includes(x)));
	assert.equal(majuscule('et'), 'Et');
	assert.equal(majuscule('écart'), 'écart');
});
