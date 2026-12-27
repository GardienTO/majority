// Forum, avatars, administration, réglages
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { MSG } from '../src/js/common/Protocole.js';
import { RULES, db, launchServer } from './helpers.mjs';

let s, chef, a, b;
before(async () => {
	s = await launchServer({ joueurs: 12, attente: 60000, question: 400, sursis: 10, battement: 10, resultat: 60, depart: 30, absence: 5000 });
	[a, b, chef] = [await s.joueur('alice'), await s.joueur('bob'), await s.joueur('chef')];
});
after(() => s.fermer());
const sansDelai = () => db.exec('UPDATE forum_messages SET cree = cree - interval \'1 minute\'');

test('forum : écrire, lire, modifier, modérer', async () => {
	assert.equal((await a.demander('api/forum/sujet', { titre: ' ', texte: 'x' })).statut, 400);
	const { id } = await a.demander('api/forum/sujet', { titre: 'Bonjour', texte: 'Premier\nmessage' });
	assert.equal((await a.demander('api/forum/repondre', { id, texte: 'vite' })).statut, 429);
	assert.deepEqual((await a.page('forum')).sujets.map(x => [x.titre, x.nouveaux]), [['Règles générales du forum', 0], ['Bonjour', 0]]);
	// Première visite de bob : tout compte comme lu ; ensuite, il voit la réponse arriver
	await b.page('forum');
	await sansDelai();
	assert.equal((await a.demander('api/forum/repondre', { id, texte: '{pf} {d6=99}' })).page, 1);
	assert.equal((await b.page('forum')).sujets[1].nouveaux, 1);
	const vu = await b.page('forum?t=' + id);
	assert.match(vu.messages[1].texte, /^\{pf=(Pile|Face)\} \{d6=[1-6]\}$/);
	assert.deepEqual(vu.messages.map(m => [m.nouveau, m.modifiable, m.premier]), [[false, false, true], [true, false, false]]);
	assert.equal((await b.page('forum')).sujets[1].nouveaux, 0);

	const [m1, m2] = (await a.page('forum?t=' + id)).messages;
	assert.deepEqual([m1.modifiable, m2.modifiable], [true, false]);
	assert.equal((await b.demander('api/forum/modifier', { id: m1.id, texte: 'pirate' })).statut, 403);
	assert.equal((await a.demander('api/forum/effacer', { id: m2.id })).statut, 400);
	assert.equal((await a.demander('api/forum/modifier', { id: m1.id, titre: 'Bonsoir', texte: 'Corrigé' })).ok, true);
	assert.equal((await b.demander('api/forum/fermer', { id, oui: true })).statut, 403);
	assert.equal((await chef.demander('api/forum/fermer', { id, oui: true })).ok, true);
	assert.equal((await b.demander('api/forum/repondre', { id, texte: 'trop tard' })).statut, 403);
	const lu = await a.page('forum?t=' + id);
	assert.deepEqual([lu.sujet.titre, lu.sujet.ferme, lu.messages[0].texte, lu.messages[0].modifiable], ['Bonsoir', true, 'Corrigé', false]);
	assert.equal((await chef.demander('api/admin/message', { id: m2.id })).ok, true);
	assert.deepEqual(await chef.demander('api/forum/effacer', { id: m1.id }).then(r => r.reste), false);
	assert.equal((await a.demander('api/page/forum?t=' + id)).statut, 404);
	assert.equal((await fetch(s.url + 'api/forum/sujet', { method: 'POST', headers: { 'X-Majority': '1', 'Content-Type': 'application/json' }, body: '{"titre":"a","texte":"b"}' })).status, 403);
});

test('avatar : un JPEG de 110 x 110, montré en partie', async () => {
	const jpeg = (l, h) => 'data:image/jpeg;base64,' + Buffer.from([0xFF, 0xD8, 0xFF, 0xC0, 0, 11, 8, 0, h, 0, l, 1, 1, 0x11, 0, 0xFF, 0xD9]).toString('base64');
	for (const image of ['data:text/html;base64,PGI+', jpeg(200, 110), 12]) assert.equal((await a.demander('api/avatar', { image })).statut, 400);
	assert.equal((await a.demander('api/avatar', { image: jpeg(110, 110) })).ok, true);
	const { avatar, perso, moi } = await a.page('stats');
	assert.ok(perso && moi && /^\/avatar\/\d+\?v=\d+$/.test(avatar));
	const r = await fetch(s.url + avatar.slice(1));
	assert.deepEqual([r.status, r.headers.get('content-type')], [200, 'image/jpeg']);
	assert.ok((await a.demander('ranks')).texte.includes(avatar));
	await a.demander('api/jouer', {});
	const l = b.ligne();
	const etat = await l.recu(MSG.ETAT);
	assert.equal(etat[1].find(j => j.id === a.id).img, avatar);
	assert.equal(etat[1].find(j => j.id === b.id).img, undefined);

	assert.equal((await chef.demander('api/admin/joueur', { id: a.id, action: 'avatar' })).ok, true);
	assert.equal((await a.page('stats')).avatar, '/img/avatar.gif');
	assert.equal((await fetch(s.url + avatar.slice(1))).status, 404);

	// Un joueur banni quitte la salle tout de suite
	const parti = l.recu(MSG.DEPART).catch(() => null);
	const la = a.ligne();
	await la.recu(MSG.ETAT);
	assert.equal((await chef.demander('api/admin/joueur', { id: a.id, action: 'bannir', oui: true })).ok, true);
	assert.equal((await parti)[1], a.id);
	assert.equal((await a.demander('api/forum/tout-lu', {})).statut, 403);
	assert.equal((await fetch(s.url + 'api/connexion-locale', { method: 'POST', headers: { 'X-Majority': '1', 'Content-Type': 'application/json' }, body: '{"pseudo":"alice"}' })).status, 403);
	const { salles } = await chef.demander('api/admin/parties');
	assert.deepEqual(salles.map(x => x.humains.map(j => j.id)), [[b.id]]);
	assert.equal((await chef.demander('api/admin/partie', { salle: salles[0].salle })).ok, true);
	assert.ok(await l.recu(MSG.INTERROMPUE));
});

test('administration : réservée, et tout est noté', async () => {
	for (const chemin of ['admin', 'api/admin/tableau', 'api/admin/joueurs']) assert.ok([403, 404].includes((await b.demander(chemin)).statut), chemin);
	assert.equal((await b.demander('api/admin/joueur', { id: b.id, action: 'admin', oui: true })).statut, 403);
	assert.equal((await chef.demander('admin')).statut, 200);
	const t = await chef.demander('api/admin/tableau');
	assert.deepEqual([t.joueurs, t.bannis, t.courbes.inscriptions.length, t.courbes.inscriptions.at(-1)[1]], [3, 1, 30, 3]);

	const agir = (id, action, d) => chef.demander('api/admin/joueur', { id, action, ...d });
	assert.equal((await agir(chef.id, 'bannir', { oui: true })).statut, 400);
	assert.equal((await agir(b.id, 'points', { n: 5 })).statut, 400);
	await db.exec('UPDATE joueurs SET parties = 9 WHERE id = $1', b.id);
	assert.equal((await agir(b.id, 'points', { n: 5 })).ok, true);
	const p = await b.page('stats');
	assert.deepEqual([p.victoires, p.stats.wins, p.place], [5, 5, 1]);
	assert.equal((await agir(b.id, 'pseudo', { pseudo: 'CHEF' })).statut, 400);
	assert.equal((await agir(b.id, 'pseudo', { pseudo: 'bobby' })).ok, true);
	assert.equal((await agir(b.id, 'parole', { heures: 24 })).ok, true);
	assert.match((await b.demander('api/forum/sujet', { titre: 'a', texte: 'b' })).erreur, /retiré la parole/);
	assert.equal((await agir(b.id, 'admin', { oui: true })).ok, true);
	assert.equal((await b.demander('api/admin/joueur', { id: chef.id, action: 'admin', oui: false })).statut, 400);
	assert.equal((await agir(b.id, 'admin', { oui: false })).ok, true);
	assert.equal((await agir(a.id, 'supprimer', { pseudo: 'alic' })).statut, 400);
	assert.equal((await agir(a.id, 'supprimer', { pseudo: 'alice' })).ok, true);
	assert.equal((await chef.demander('api/admin/joueurs?filtre=bannis')).total, 0);
	const j = await chef.demander('api/admin/journal');
	assert.deepEqual([j.lignes[0].action, j.lignes[0].nom_cible, j.lignes[0].cible], ['a supprimé le compte', 'alice', null]);
	assert.equal(j.total, 10);
});

test('réglages, annonce et fermeture', async () => {
	assert.equal((await chef.demander('api/admin/reglages', { joueurs: 2 })).statut, 400);
	assert.equal((await chef.demander('api/admin/reglages', { joueurs: 5, delaiForum: 0, annonce: 'Fête <ce soir>' })).joueurs, 5);
	assert.equal(RULES.joueurs, 5);
	assert.match((await b.demander('ranks')).texte, /class="annonce">Fête &#60;ce soir&#62;/);
	await chef.demander('api/admin/reglages', { ferme: true, raison: 'On repeint' });
	assert.deepEqual(await b.demander('api/jouer', {}).then(r => [r.statut, r.erreur]), [503, 'On repeint']);
	assert.equal((await b.demander('forum')).statut, 503);
	assert.equal((await b.demander('')).statut, 200);
	assert.equal((await b.page('index')).ferme, 'On repeint');
	assert.equal((await chef.demander('forum')).statut, 200);
	await chef.demander('api/admin/reglages', { ferme: false });
	assert.equal((await b.demander('forum')).statut, 200);
});
