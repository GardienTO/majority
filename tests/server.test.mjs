import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { CMD, MSG } from '../src/js/common/Protocole.js';
import { RULES, db, jusqua, launchServer, pause } from './helpers.mjs';

let s;
before(async () => s = await launchServer({ joueurs: 12, attente: 200, question: 400, sursis: 10, battement: 10, resultat: 60, depart: 30, absence: 80 }));
after(() => s.fermer());

// Répond à chaque question ; choix(numéro) donne la réponse
const repondre = (l, choix) => l.surMessage = m => m[0] === MSG.QUESTION && choix(m[1]) != null && l.envoyer(CMD.REPONSE, m[1], choix(m[1]));
const suivre = async (j, regle) => {
	const l = j.ligne();
	if (regle) repondre(l, regle);
	await l.recu(MSG.ETAT);
	return l;
};

test('une partie entière : salle pleine, votes, vies, gagnants, statistiques', async () => {
	const a = await s.joueur('alice');
	const l = await suivre(a, () => 0);
	const etat = l.dernier(MSG.ETAT);
	assert.equal(etat[4].moi, a.id);
	const fin = await l.recu(MSG.FIN);
	assert.equal(l.tous(MSG.ARRIVEE).length + etat[1].length, 12);
	const resultats = l.tous(MSG.RESULTAT);
	assert.ok(resultats.length >= 3);

	// On recompte tout à partir des messages
	const vies = Object.fromEntries([...etat[1], ...l.tous(MSG.ARRIVEE).map(m => m[1])].map(j => [j.id, 3]));
	const attendu = { good: 0, bad: 0 };
	for (const [, comptes, bonnes, votes] of resultats) {
		const enVie = Object.keys(vies).filter(id => vies[id] > 0);
		assert.deepEqual(Object.keys(votes).sort(), enVie.sort());
		for (const k of [0, 1, 2]) assert.equal(comptes[k], Object.values(votes).filter(v => v === k).length);
		assert.deepEqual(bonnes, [0, 1, 2].filter(k => comptes[k] && comptes[k] === Math.max(...comptes)));
		if (votes[a.id] != null) attendu[bonnes.includes(votes[a.id]) ? 'good' : 'bad']++;
		for (const id of enVie) if (!bonnes.includes(votes[id])) vies[id]--;
	}
	const survivants = Object.keys(vies).filter(id => vies[id] > 0).map(Number);
	assert.ok(survivants.length <= 2);
	if (survivants.length) assert.deepEqual([...fin[1]].sort(), survivants.sort());

	const p = await a.page('stats');
	assert.equal(p.parties, 1);
	assert.equal(p.victoires, fin[1].includes(a.id) ? 1 : 0);
	assert.equal(p.stats.good ?? 0, attendu.good);
	assert.equal(p.stats.bad ?? 0, attendu.bad);
	assert.equal(p.stats.plays, 1);
	assert.deepEqual(await db.one('SELECT etat, humains, questions FROM parties'), { etat: 'finie', humains: 1, questions: resultats.length });
	assert.equal((await a.page('ranks')).joueurs[0].id, a.id);
	l.fermer();
});

test('le vote des autres reste caché jusqu\'au résultat', async () => {
	const [a, b] = [await s.joueur('bob'), await s.joueur('carole')];
	const la = await suivre(a, () => 1), lb = await suivre(b);
	await lb.recu(MSG.VOTE, m => m[1] === a.id);
	assert.equal(lb.dernier(MSG.VOTE).length, 2);
	assert.deepEqual((await la.recu(MSG.VOTE, m => m[1] === a.id)).slice(1), [a.id, 1]);
	const r = await lb.recu(MSG.RESULTAT);
	assert.equal(r[3][a.id], 1);
	assert.equal(r[3][b.id], null);
	assert.ok(la.tous(MSG.VOTE).filter(m => m[1] < 0).every(m => m.length === 2));

	// carole ne répond jamais : éliminée après trois questions, elle peut partir
	await jusqua(() => lb.tous(MSG.RESULTAT).length >= 3 || lb.dernier(MSG.FIN), 'élimination');
	if (!lb.dernier(MSG.FIN)) {
		lb.envoyer(CMD.ABANDON);
		assert.equal((await lb.recu(MSG.ALLER))[1], '/stats?fin');
		await jusqua(async () => (await b.page('stats')).parties === 1, 'partie comptée');
	}
	await la.recu(MSG.FIN);
	la.fermer();
	lb.fermer();
});

test('réponses invalides, en double ou en retard', async () => {
	const a = await s.joueur('denis');
	const l = await suivre(a);
	l.ws.send('pas du json');
	l.envoyer(CMD.REPONSE, 1, 0);
	await l.recu(MSG.QUESTION);
	for (const m of [[CMD.REPONSE, 1, 3], [CMD.REPONSE, 1, '0'], [CMD.REPONSE, 9, 0], [CMD.REPONSE, 1, 2], [CMD.REPONSE, 1, 0], [CMD.ABANDON], {}, [99]]) l.ws.send(JSON.stringify(m));
	assert.equal((await l.recu(MSG.RESULTAT))[3][a.id], 2);
	await l.recu(MSG.QUESTION, m => m[1] === 2);
	l.envoyer(CMD.REPONSE, 1, 0);
	assert.equal((await l.recu(MSG.TROP_TARD))[1], 1);
	assert.equal(l.tous(MSG.ALLER).length, 0, 'abandon refusé tant qu\'on est en vie');
	l.envoyer(CMD.PING, 42);
	assert.equal((await l.recu(MSG.PONG))[1], 42);
	await l.recu(MSG.FIN);
	l.fermer();
});

test('on retrouve sa partie après une coupure', async () => {
	const a = await s.joueur('emma');
	const l = await suivre(a, () => 0);
	await l.recu(MSG.QUESTION, m => m[1] === 2);
	l.fermer();
	const l2 = await suivre(a, () => 0);
	assert.equal(l2.dernier(MSG.ETAT)[3], null);
	assert.ok((await l2.recu(MSG.QUESTION))[1] >= 2);
	await l2.recu(MSG.FIN);
	l2.fermer();
	assert.equal((await a.page('stats')).parties, 1);
});

test('une partie finie sans le joueur lui est annoncée une fois', async () => {
	const a = await s.joueur('fanny');
	const l = await suivre(a);
	await l.recu(MSG.QUESTION);
	l.fermer();
	await jusqua(async () => (await a.page('stats')).parties === 1, 'fin de partie');
	await jusqua(() => db.val('SELECT etat = \'finie\' FROM parties ORDER BY id DESC LIMIT 1'), 'partie close');
	const l2 = a.ligne();
	assert.deepEqual(await l2.recu(MSG.INTERROMPUE), [MSG.INTERROMPUE, false]);
	const l3 = await suivre(a);
	assert.notEqual(l3.dernier(MSG.ETAT)[3], null);
	l3.fermer();
	await pause(200);
});

test('défaite déjà vue : la page rechargée ne l\'annonce plus, et la partie attend « Quitter »', async () => {
	const a = await s.joueur('jeanne');
	const aller = async adresse => (await fetch(s.url + adresse, { headers: { cookie: a.cookie }, redirect: 'manual' })).headers.get('location');
	assert.equal(await aller('play'), '/', 'pas de partie : bouton « Je joue ! »');
	assert.equal(await aller(''), null);
	assert.equal((await fetch(s.url + 'api/jouer', { method: 'POST', headers: { cookie: a.cookie, 'X-Majority': '1' } })).status, 200);
	assert.equal(await aller(''), '/play', 'en partie : l\'accueil ramène au jeu');
	assert.equal(await aller('play'), null);

	const avant = RULES.question;
	RULES.question = 150;
	try {
		// Jamais de réponse : trois vies perdues, la dernière sans témoin
		const l = await suivre(a);
		assert.equal(l.dernier(MSG.ETAT)[4].connu, true);
		await l.recu(MSG.RESULTAT, () => l.tous(MSG.RESULTAT).length === 2);
		await l.recu(MSG.QUESTION, m => m[1] === 3);
		l.fermer();
		await jusqua(async () => (await a.page('stats')).stats.plays === 1, 'éliminée sans le voir');
		const l2 = await suivre(a);
		assert.equal(l2.dernier(MSG.ETAT)[4].connu, false, 'elle l\'apprend');
		l2.fermer();

		await pause(30);
		assert.equal(await aller('play'), null, 'page fermée : la partie continue');
		const l3 = await suivre(a);
		assert.equal(l3.dernier(MSG.ETAT)[4].connu, true, 'une seule fois');
		l3.envoyer(CMD.ABANDON);
		assert.equal((await l3.recu(MSG.ALLER))[1], '/stats?fin');
		assert.equal(await aller('play'), '/', 'partie quittée : retour au bouton');
		l3.fermer();
	} finally {
		RULES.question = avant;
	}
});

test('défaite déjà vue : rechargée pendant un résultat suivant, la page ne l\'annonce pas non plus', async () => {
	const { Partie } = await import('../server/game/partie.mjs');
	const p = new Partie(() => {}, () => {});
	const etat = j => {
		const recus = [];
		p.brancher(j, { send: b => recus.push(JSON.parse(b)) });
		j.lignes.clear();
		return recus[0][4].connu;
	};
	try {
		p.joueurs.set(1, { id: 1, nom: 'jeanne', pts: 0, vies: 0, avant: 1, rep: null, vu: 2, perdu: 3, lignes: new Set(), compte: {} });
		const j = p.joueurs.get(1);
		Object.assign(p, { tirage: { question: { question: 'q' }, sources: [] }, limite: Date.now(), resultat: [MSG.RESULTAT, [0, 0, 0], [], {}] });
		p.etat = 'resultat';
		p.numero = 3;
		assert.equal(etat(j), false, 'le résultat qui l\'élimine');
		assert.equal(etat(j), true);
		j.avant = 0;
		p.numero = 4;
		assert.equal(etat(j), true, 'le résultat suivant ne la concerne plus');
	} finally {
		p.annulerMinuteurs();
	}
});

test('moutons vifs : la question finit dès que les joueurs ont voté, et sans traîner entre moutons', async () => {
	const avant = RULES.question;
	RULES.question = 6000;
	try {
		const j = await s.joueur('pressée'), durees = [];
		await fetch(s.url + 'api/jouer', { method: 'POST', headers: { cookie: j.cookie, 'X-Majority': '1' } });
		const l = j.ligne();
		let debut;
		l.surMessage = m => {
			if (m[0] === MSG.QUESTION) {
				debut = Date.now();
				l.envoyer(CMD.REPONSE, m[1], 0);
			} else if (m[0] === MSG.RESULTAT) {
				durees.push([Date.now() - debut, Object.keys(m[3]).includes(String(j.id))]);
				assert.ok(Object.values(m[3]).every(r => r != null), 'aucun mouton endormi');
			}
		};
		await jusqua(() => l.dernier(MSG.FIN), 'fin de la partie', 60000);
		// À 30 s par question : 4 s au plus après le vote du joueur, comme entre moutons (marge comprise)
		for (const [ms, joue] of durees) assert.ok(ms < 1100, `${ms} ms, ${joue ? 'avec' : 'sans'} joueur`);
		l.fermer();
	} finally {
		RULES.question = avant;
	}
});

test('questions : vrais tirages d\'époque d\'abord, puis tirés à la manière d\'origine', async () => {
	const { tirer } = await import('../server/game/questions.mjs');
	const reste = 'SELECT COUNT(*)::int FROM tirages WHERE servi IS NULL';
	const n = await db.val(reste);
	assert.ok(n > 400);
	const t = await tirer();
	assert.equal(await db.val(reste), n - 1);
	assert.ok(await db.one('SELECT 1 FROM tirages WHERE question = $1 AND servi IS NOT NULL', t.question.question));
	assert.equal(t.sources.length, 3);
	const libres = (await db.all('SELECT id FROM tirages WHERE servi IS NULL')).map(x => x.id);
	await db.exec('UPDATE tirages SET servi = now() WHERE servi IS NULL');
	try {
		for (let i = 0; i < 60; i++) {
			const { question, sources } = await tirer();
			assert.ok(question.id && question.question.length <= 90);
			assert.equal(new Set(sources.map(x => x.reponse.toLowerCase())).size, 3);
			for (const x of sources) assert.ok(!/^[a-z]|\d/.test(x.reponse) && x.reponse.length <= 20, x.reponse);
		}
	} finally {
		await db.exec('UPDATE tirages SET servi = NULL WHERE id = ANY($1::int[])', libres);
	}
});

test('salle d\'attente quittée : la place se libère', async () => {
	const [a, b] = [await s.joueur('gilles'), await s.joueur('hugo')];
	RULES.moutons = false;
	try {
		const la = await suivre(a), lb = await suivre(b);
		lb.fermer();
		assert.equal((await la.recu(MSG.DEPART))[1], b.id);
		la.fermer();
		await pause(150);
		const l3 = await suivre(b);
		assert.equal(l3.dernier(MSG.ETAT)[1].length, 1, 'nouvelle salle');
		l3.fermer();
		await pause(150);
	} finally {
		RULES.moutons = true;
	}
});

test('MDR : limité, compté, et bêtisier au-delà de cinq rieurs', async () => {
	const moutons = RULES.moutons, joueurs = RULES.joueurs;
	Object.assign(RULES, { moutons: false, joueurs: 6 });
	try {
		const js = [];
		for (let i = 0; i < 6; i++) js.push(await s.joueur('rieur' + i));
		const ls = [];
		for (const j of js) ls.push(await suivre(j, () => 0));
		const avant = (await js[0].page('bestof')).questions.filter(q => !q.archive).length;
		await ls[0].recu(MSG.QUESTION);
		for (const l of ls.slice(0, 5)) l.envoyer(CMD.MDR, 1);
		await ls[5].recu(MSG.QUESTION, m => m[1] === 2);
		const b = (await js[0].page('bestof')).questions.filter(q => !q.archive);
		assert.equal(b.length, avant + 1);
		assert.equal(b[0].question, ls[0].tous(MSG.QUESTION)[0][2]);
		assert.equal(b[0].rires, 5);
		assert.equal((await js[0].page('stats')).stats.mdr3, 1);
		// Tous du même avis : personne ne perd, la partie continue
		for (let n = 2; n <= 6; n++) {
			await ls[0].recu(MSG.QUESTION, m => m[1] === n);
			ls[0].envoyer(CMD.MDR, n);
		}
		assert.equal((await ls[0].recu(MSG.LIMITE_MDR))[1], 5);
		assert.equal(ls[0].tous(MSG.MDR).filter(m => m[1] === js[0].id).length, 5);
		// Trois votent autre chose jusqu'à la fin
		ls.forEach((l, i) => repondre(l, () => i < 2 ? 0 : i < 4 ? 1 : 2));
		RULES.gagnants = 6;
		await ls[0].recu(MSG.FIN);
		ls.forEach(l => l.fermer());
	} finally {
		Object.assign(RULES, { moutons, joueurs, gagnants: 2 });
	}
});

test('connexions refusées et pages', async () => {
	const { Ligne } = await import('./helpers.mjs');
	const l = new Ligne(s.url, 'majority_session=faux');
	await jusqua(() => l.erreur, 'refus');
	assert.match(l.erreur.message, /403/);
	assert.equal((await fetch(s.url + 'api/connexion-locale', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"pseudo":"x"}' })).status, 403);
	assert.equal((await fetch(s.url + 'api/page/user?id=999999')).status, 404);
	assert.equal((await fetch(s.url + 'api/page/user?id=abc')).status, 404);
	const r = await fetch(s.url + 'user/12', { redirect: 'manual' });
	assert.equal(r.headers.get('location'), '/user?id=12');
	const a = await s.joueur('alice');
	assert.equal((await a.page('ranks?user=ALICE')).trouve, a.id);
	assert.equal((await a.page('ranks?user=inconnu')).introuvable, true);
	const b = await a.page('bestof?page=9999');
	assert.equal(b.page, b.pages);
});

test('à l\'arrêt, la partie est annulée et annoncée', async () => {
	const { fermerSalles } = await import('../server/game/salles.mjs');
	const a = await s.joueur('iris');
	const l = await suivre(a);
	await l.recu(MSG.QUESTION);
	await fermerSalles();
	assert.deepEqual(await l.recu(MSG.INTERROMPUE), [MSG.INTERROMPUE, true]);
	assert.equal(await db.val('SELECT etat FROM parties ORDER BY id DESC LIMIT 1'), 'annulee');
	assert.equal((await a.page('stats')).parties, 0);
	l.fermer();
});
