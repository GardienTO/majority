// Rendez-vous : proposer, s'inscrire, agenda, salle à l'heure dite, taille des salles
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { MSG, SALLE } from '../src/js/common/Protocole.js';
import { RULES, db, jusqua, launchServer, pause } from './helpers.mjs';

const H = 3600000, J = 24 * H, dans = ms => Math.floor((Date.now() + ms) / 60000) * 60000;
let s, a, b, c, chef;
before(async () => {
	s = await launchServer({ joueurs: 8, attente: 200, question: 300, sursis: 10, battement: 10, resultat: 40, depart: 200, absence: 5000 });
	[a, b, c, chef] = [await s.joueur('alice'), await s.joueur('bob'), await s.joueur('carl'), await s.joueur('chef')];
});
after(() => s.fermer());
const proposer = (j, date, texte = '') => j.demander('api/rendez-vous/proposer', { date, texte });
const venir = (j, id, oui = true) => j.demander('api/rendez-vous/venir', { id, oui });
const voir = async (j, id) => (await j.page('rendez-vous')).rendezvous.find(r => r.id === id);
const pastille = async j => /class="pastille"/.test((await j.demander('ranks')).texte);

test('proposer, s\'inscrire, noter dans son agenda, annuler', async () => {
	for (const date of [undefined, 'x', 1.5, NaN, 1e300, dans(-H), dans(90 * J)]) assert.equal((await proposer(a, date)).statut, 400, String(date));
	const { id } = await proposer(a, dans(3 * J), ' Venez <nombreux> ');
	assert.equal((await proposer(a, dans(J))).statut, 400);
	// Le nouveau rendez-vous est signalé aux autres, jusqu'à leur visite
	assert.deepEqual([await pastille(a), await pastille(b)], [false, true]);
	let r = await voir(b, id);
	assert.equal(await pastille(b), false);
	assert.deepEqual([r.etat, r.texte, r.amoi, r.annulable, r.moi, r.inscrits, r.ouvert], ['fixe', 'Venez <nombreux>', false, false, false, 1, false]);
	await venir(b, id);
	await venir(b, id);
	await venir(c, id);
	await venir(c, id, false);
	r = await voir(b, id);
	assert.deepEqual([r.moi, r.inscrits, r.joueurs.map(x => x.pseudo)], [true, 2, ['alice', 'bob']]);
	assert.equal((await c.page('index')).rdv.inscrits, 2);
	assert.equal((await c.demander('api/jouer', { rdv: id })).statut, 400);

	const f = await fetch(`${s.url}rendez-vous/majority-${id}.ics`), t = await f.text();
	assert.match(f.headers.get('content-type'), /^text\/calendar/);
	assert.ok(t.includes('DTSTART:' + new Date(r.debut).toISOString().replace(/[-:]|\.\d+/g, '')) && t.includes('TRIGGER:-PT15M') && t.endsWith('END:VCALENDAR\r\n'));
	assert.ok(t.split('\r\n').every(l => Buffer.byteLength(l) <= 75));
	assert.equal((await fetch(`${s.url}rendez-vous/majority-999.ics`)).status, 404);

	assert.equal((await b.demander('api/rendez-vous/annuler', { id })).statut, 403);
	assert.equal((await b.demander('api/admin/rendezvous', { id })).statut, 403);
	assert.equal((await voir(chef, id)).annulable, true);
	assert.equal((await chef.demander('api/admin/rendezvous', { id })).ok, true);
	assert.equal((await chef.demander('api/admin/journal')).lignes[0].action, 'a annulé un rendez-vous : « Venez <nombreux> »');
	assert.equal((await chef.demander('api/admin/rendezvous')).rendezvous[0].etat, 'annule');
	assert.deepEqual([await pastille(b), await pastille(c)], [true, false]);
	assert.deepEqual([(await voir(b, id)).etat, await voir(c, id)], ['annule', undefined]);
	assert.equal((await venir(b, id)).statut, 404);
	assert.equal((await b.page('index')).rdv, null);
	// Personne d'autre n'était inscrit : rien ne reste
	const seul = (await proposer(b, dans(2 * H))).id;
	assert.equal((await b.demander('api/rendez-vous/annuler', { id: seul })).ok, true);
	assert.equal(await voir(b, seul), undefined);
});

test('beaucoup d\'inscrits : l\'auteur ne peut plus annuler, un administrateur si', async () => {
	const { id } = await proposer(a, dans(2 * J)), amis = [b, c];
	for (const nom of ['dora', 'emile', 'fanny']) amis.push(await s.joueur(nom));
	for (const j of amis.slice(1)) await venir(j, id);
	const droits = async () => (({ annulable, bloque }) => [annulable, bloque])(await voir(a, id));
	assert.deepEqual(await droits(), [true, false], 'quatre autres : encore possible');
	await venir(b, id);
	assert.deepEqual(await droits(), [false, true]);
	assert.equal((await a.demander('api/rendez-vous/annuler', { id })).statut, 403);
	assert.equal((await voir(a, id)).etat, 'fixe');
	// Se désinscrire reste possible, sans rendre l'annulation
	await venir(a, id, false);
	assert.deepEqual([(await voir(a, id)).inscrits, ...await droits()], [5, false, true]);
	assert.equal((await voir(chef, id)).annulable, true);
	assert.equal((await chef.demander('api/admin/rendezvous', { id })).ok, true);
	assert.equal((await voir(b, id)).etat, 'annule');
	// L'annonce ne doit pas suivre dans les tests suivants
	await db.exec('DELETE FROM rendezvous WHERE id = $1', id);
});

const bientot = async (j, ms) => {
	const { id } = await proposer(j, dans(2 * H)), debut = new Date(Date.now() + ms);
	await db.exec('UPDATE rendezvous SET debut = $2 WHERE id = $1', id, debut);
	return id;
};
test('la salle ouvre avant l\'heure, et les moutons attendent l\'heure dite', async () => {
	const id = await bientot(b, 1500), debut = Date.now() + 1500;
	assert.equal((await voir(b, id)).ouvert, true);
	// Inscrit : « Je joue ! » mène au rendez-vous. Les autres entrent par la page, ou jouent une partie ordinaire
	await b.demander('api/jouer', {});
	await a.demander('api/jouer', { rdv: id });
	const lb = b.ligne(), la = a.ligne(), lc = c.ligne();
	const etat = await la.recu(MSG.ETAT);
	assert.ok(etat[1].every(j => !j.mouton) && etat[1].some(j => j.id === b.id));
	assert.equal(etat[4].attente[0], SALLE.HEURE);
	assert.ok(etat[4].attente[1] > 1000);
	await lc.recu(MSG.FIN);
	assert.ok(!lc.tous(MSG.ARRIVEE).some(m => m[1].id === a.id));
	assert.ok(la.tous(MSG.ARRIVEE).every(m => !m[1].mouton) || Date.now() >= debut);
	await jusqua(() => la.tous(MSG.ARRIVEE).some(m => m[1].mouton), 'moutons');
	assert.ok(Date.now() >= debut - 50);
	await la.recu(MSG.QUESTION);
	assert.equal((await voir(c, id)).ouvert, false);
	await Promise.all([la.recu(MSG.FIN), lb.recu(MSG.FIN)]);
});

test('sans moutons, on commence avec les présents', async () => {
	await db.exec('DELETE FROM rendezvous');
	RULES.moutons = false;
	const id = await bientot(a, 300);
	const l = [];
	for (const j of [a, b, c]) {
		// c attendait déjà dans une salle ordinaire
		if (j === c) await c.demander('api/jouer', {});
		assert.equal((await j.demander('api/jouer', { rdv: id })).ok, true);
		l.push(j.ligne());
	}
	await Promise.all(l.map(x => x.recu(MSG.RESULTAT)));
	assert.equal(Object.keys(l[0].tous(MSG.RESULTAT)[0][3]).length, 3);
	await pause(20);
	RULES.moutons = true;
});

test('salle ordinaire : de vrais joueurs d\'abord, puis des moutons, et un joueur prend la place d\'un mouton', async () => {
	Object.assign(RULES, { joueurs: 4, attente: 400, renfort: 900 });
	const [d, e] = [await s.joueur('dora'), await s.joueur('eric')];
	await d.demander('api/jouer', {});
	const l = d.ligne(), etat = await l.recu(MSG.ETAT);
	assert.equal(etat[4].attente[0], SALLE.JOUEURS);
	assert.ok(etat[4].attente[1] > 0 && etat[4].attente[1] <= 400);
	assert.equal(etat[1].length, 1);
	// Le joueur est prévenu avant le premier mouton
	await jusqua(() => l.tous(MSG.ARRIVEE).length === 2, 'deux moutons');
	const i = l.messages.findIndex(m => m[0] === MSG.ATTENTE && m[1] === SALLE.MOUTONS);
	assert.ok(i >= 0 && i < l.messages.findIndex(m => m[0] === MSG.ARRIVEE));
	await e.demander('api/jouer', {});
	assert.ok((await l.recu(MSG.DEPART))[1] < 0);
	await l.recu(MSG.ARRIVEE, m => m[1].id === e.id);
	await l.recu(MSG.RESULTAT);
	assert.equal(Object.keys(l.tous(MSG.RESULTAT)[0][3]).length, 4);
	assert.equal(l.tous(MSG.PRET).length, 1);
	await l.recu(MSG.FIN);
});

// Fait entrer n joueurs, et rend leurs lignes
async function foule(nom, n, ms = 0) {
	const l = [], js = await Promise.all(Array.from({ length: n }, (_, i) => s.joueur(nom + i)));
	for (const j of js) {
		await j.demander('api/jouer', {});
		l.push(j.ligne());
		await l.at(-1).recu(MSG.ETAT);
		if (ms) await pause(ms);
	}
	return l;
}
test('assez de vrais joueurs : la salle se remplit encore, mais pas indéfiniment, et sans mouton', async () => {
	Object.assign(RULES, { joueurs: 3, joueursMax: 50, attente: 5000, patience: 500, patienceMax: 5000 });
	// Trois suffisent, deux autres arrivent pendant le sursis : tous ensemble
	const l = await foule('presse', 5, 100);
	assert.equal(l[0].dernier(MSG.ATTENTE)[1], SALLE.DERNIERS);
	assert.ok(!l[0].tous(MSG.PRET).length);
	await Promise.all(l.map(x => x.recu(MSG.RESULTAT)));
	assert.ok(Object.keys(l[4].tous(MSG.RESULTAT)[0][3]).length === 5 && !l[0].tous(MSG.ARRIVEE).some(m => m[1].mouton));

	// Salle comble : départ immédiat, les suivants dans une autre
	Object.assign(RULES, { joueursMax: 4, patience: 60000, patienceMax: 60000 });
	const c = await foule('comble', 5);
	await c[0].recu(MSG.PRET);
	assert.deepEqual([c[4].dernier(MSG.ETAT)[1].length, c[4].tous(MSG.PRET).length], [1, 0]);

	// Un départ fait repasser sous le nombre : on attend de nouveau ; et une arrivée régulière ne retient pas la salle au-delà du maximum
	Object.assign(RULES, { patience: 400, patienceMax: 700, joueursMax: 50, absence: 150 });
	await foule('comble-b', 1);
	const p = await foule('comble-c', 1);
	await jusqua(() => p[0].tous(MSG.ATTENTE).some(m => m[1] === SALLE.DERNIERS) || p[0].dernier(MSG.ETAT)[4].attente[0] === SALLE.DERNIERS, 'sursis');
	p[0].fermer();
	await jusqua(() => c[4].dernier(MSG.ATTENTE)?.[1] === SALLE.JOUEURS, 'de nouveau en attente');
	await pause(500);
	assert.equal(c[4].tous(MSG.PRET).length, 0);
	const d = Date.now(), f = foule('flot', 8, 150);
	await c[4].recu(MSG.PRET);
	assert.ok(Date.now() - d < 1600, 'départ au bout du maximum : ' + (Date.now() - d));
	await f;
	RULES.absence = 5000;
});

test('rendez-vous à plus de monde que prévu : tous dans la même salle, et une autre au-delà du maximum', async () => {
	await db.exec('DELETE FROM rendezvous');
	Object.assign(RULES, { joueurs: 4, joueursRdv: 6, patience: 150 });
	const id = await bientot(a, 1500), js = await Promise.all(Array.from({ length: 8 }, (_, i) => s.joueur('foule' + i))), l = [];
	for (const j of js) {
		assert.equal((await j.demander('api/jouer', { rdv: id })).ok, true);
		l.push(j.ligne());
	}
	await Promise.all(l.map(x => x.recu(MSG.ETAT)));
	await pause(300);
	assert.ok(l.every(x => !x.tous(MSG.PRET).length), 'la salle pleine attend l\'heure');
	await Promise.all(l.map(x => x.recu(MSG.RESULTAT)));
	const tailles = l.map(x => Object.keys(x.tous(MSG.RESULTAT)[0][3]).length);
	// Six joueurs sans mouton, puis deux joueurs et deux moutons
	assert.deepEqual(tailles, [6, 6, 6, 6, 6, 6, 4, 4]);
});
