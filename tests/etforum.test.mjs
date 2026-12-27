// Forum relié à une section du forum d'Eternaltwin (MAJORITY_ETWIN_FORUM)
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { fromHtml, toMarktwin } from '../server/game/marktwin.mjs';

process.env.MAJORITY_ETWIN_FORUM = 'majority';
const { db, entrer, faux, lancer, partir, url, uuid } = await import('./etwin.mjs');
const { fermerPages, ouvrirPage, vraiFetch } = await import('./pages.mjs');

// Le temps avance à la demande : les copies sont relues au bout de quelques secondes
const maintenant = Date.now;
let avance = 0;
Date.now = () => maintenant() + avance;
const plusTard = () => avance += 60000;

// Le forum d'Eternaltwin, réduit à une section
const section = { id: uuid('section'), key: 'majority' };
let sujets = [], numeros = 0, panne = false;
const date = () => new Date(Date.now() + ++numeros).toISOString();
const revision = html => ({ id: uuid('v' + ++numeros), time: date(), content: { html } });
const message = (nom, html) => ({
	id: uuid('m' + ++numeros), ctime: date(), revisions: { items: [revision(html)], count: 1 },
	author: nom ? { type: 'UserForumActor', user: { id: uuid(nom), display_name: { current: { value: nom } } } } : { type: 'RoleForumActor' },
});
const nouveau = (nom, title, html) => {
	const t = { id: uuid('s' + ++numeros), title, ctime: date(), is_pinned: false, is_locked: false, section, l: [message(nom, html)] };
	sujets.unshift(t);
	return t;
};
const tranche = (l, q) => ({ count: l.length, items: l.slice(+q.get('offset'), +q.get('offset') + 2) });
faux.forum = (methode, chemin, nom, corps) => {
	if (panne) return [500, {}];
	const u = new URL(chemin, 'http://x'), [quoi, id] = u.pathname.slice(1).split('/');
	if (methode !== 'GET' && (!nom || faux.sansForum.has(nom))) return [nom === 'perdu' ? 401 : 403, {}];
	if (quoi === 'sections') {
		if (methode === 'GET') return [200, { ...section, threads: tranche(sujets.map(({ l, ...t }) => ({ ...t, posts: { count: l.length }, last_post: { id: l.at(-1).id } })), u.searchParams) }];
		const { l, ...t } = nouveau(nom, corps.title, corps.body);
		return [200, { ...t, posts: { count: 1, items: l } }];
	}
	if (quoi === 'threads') {
		const s = sujets.find(t => t.id === id);
		if (!s) return [404, {}];
		const { l, ...t } = s;
		if (methode === 'GET') return [200, { ...t, posts: tranche(l, u.searchParams) }];
		if (t.is_locked) return [403, {}];
		l.push(message(nom, corps.body));
		return [200, l.at(-1)];
	}
	const m = sujets.map(t => t.l.at(-1)).find(p => p.id === id && p.author.user?.id === uuid(nom));
	if (!m) return [403, {}];
	if (corps.last_revision_id !== m.revisions.items.at(-1).id) return [409, {}];
	m.revisions = { items: [...m.revisions.items, revision(corps.content)], count: m.revisions.count + 1 };
	return [200, m];
};

async function joueur(nom) {
	const { cookie, compte } = await entrer(nom);
	const lire = async t => (await (await vraiFetch(`${url}api/page/forum${t ? '?t=' + t : ''}`, { headers: { cookie } })).json()).donnees;
	const envoyer = async (action, corps) => (await vraiFetch(url + 'api/' + action, { method: 'POST', headers: { cookie, 'Content-Type': 'application/json', 'X-Majority': '1' }, body: JSON.stringify(corps) })).json();
	return { id: compte.id, cookie, lire, envoyer };
}

let fermer, a;
before(async () => {
	fermer = await lancer();
	a = await joueur('Alice');
});
after(async () => {
	fermerPages();
	await fermer();
});

test('la connexion demande la permission, et ramène au forum', async () => {
	assert.equal((await partir()).cible.searchParams.get('scope'), 'base forum:write');
	const vers = async q => (await (await partir('?forum=' + q)).revenir({ code: 'Zoe' })).headers.get('location');
	assert.deepEqual([await vers('12'), await vers('//mechant.example')], ['/majority/forum?t=12', '/majority/forum']);
	faux.sansForum.add('Refus');
	const r = await joueur('Refus');
	assert.equal((await r.lire()).sansAcces, true);
	assert.match((await r.envoyer('forum/sujet', { titre: 'Non', texte: 'non' })).erreur, /reconnectez-vous/);
	assert.equal((await a.lire()).sansAcces, false);
	const jeton = await db.val('SELECT donnees->>\'acces\' FROM sessions WHERE joueur = $1', a.id);
	assert.equal(jeton, 'Alice');
	for (const p of ['forum', 'index', 'stats']) assert.doesNotMatch(await (await vraiFetch(url + 'api/page/' + p, { headers: { cookie: a.cookie } })).text(), /"acces"/, 'le jeton ne sort pas du serveur');
});

test('un sujet de là-bas se lit ici, sans tirage inventé', async () => {
	const t = nouveau('Inconnu', 'Bonjour', 'Un <strong>gras</strong> {d6=6} &lt;script&gt;');
	t.l.push(message(null, 'Un modérateur'), message('Alice', 'Moi'), { ...message('Inconnu', ''), revisions: { count: 2, items: [revision(null)] } });
	plusTard();
	const l = (await a.lire()).sujets.find(x => x.titre === 'Bonjour');
	assert.deepEqual([l.pseudo, l.joueur, l.reponses, l.dernier_pseudo], ['Inconnu', null, 2, 'Alice']);
	const d = await a.lire(l.id);
	assert.deepEqual(d.messages.map(m => [m.pseudo, m.joueur, m.moderation, m.modifiable, m.effacable]),
		[['Inconnu', null, false, false, false], ['Modération', null, true, false, false], ['Alice', a.id, false, true, false]]);
	assert.equal(d.messages[0].texte, 'Un **gras** [d6 : 6] <script>');
	assert.ok(d.sujet.url.endsWith('/forum/threads/' + t.id));
	// Un auteur qui se met à jouer retrouve ses messages
	const i = await joueur('Inconnu');
	plusTard();
	assert.equal((await a.lire(l.id)).messages[0].joueur, i.id);
	t.title = 'Renommé';
	t.is_locked = true;
	t.l.splice(1, 1);
	plusTard();
	const apres = await a.lire(l.id);
	assert.deepEqual([apres.sujet.titre, apres.sujet.ferme, apres.messages.length], ['Renommé', true, 2]);
	assert.match((await a.envoyer('forum/repondre', { id: l.id, texte: 'x' })).erreur, /fermé/);
	sujets = sujets.filter(x => x !== t);
	plusTard();
	assert.equal((await a.lire()).sujets.some(x => x.id === l.id), false);
});

test('écrire, répondre et modifier passent par Eternaltwin', async () => {
	const { id } = await a.envoyer('forum/sujet', { titre: 'X', texte: 'Je lance {d6}' });
	const t = sujets[0];
	assert.equal(t.title, 'X…');
	assert.match(t.l[0].revisions.items[0].content.html, /^Je lance _Dé à 6 faces : [1-6]_$/);
	assert.match((await a.envoyer('forum/repondre', { id, texte: 'vite' })).erreur, /Patientez/);
	plusTard();
	let d = await a.lire(id);
	assert.match(d.messages[0].texte, /^Je lance \{d6=[1-6]\}$/, 'le tirage reste');
	assert.match((await a.envoyer('forum/modifier', { id: d.messages[0].id, texte: 'triche' })).erreur, /tirage/);
	const b = await joueur('Bob');
	assert.deepEqual(await b.envoyer('forum/repondre', { id, texte: 'Ma //réponse//' }), { page: 1 });
	d = await b.lire(id);
	const m = d.messages[1].id;
	assert.deepEqual(await b.envoyer('forum/modifier', { id: m, texte: '__Mieux__' }), { ok: true });
	assert.match((await a.envoyer('forum/modifier', { id: m, texte: 'pirate' })).erreur, /ne pouvez pas/);
	assert.match((await b.envoyer('forum/effacer', { id: m })).erreur, /Eternaltwin/);
	plusTard();
	d = await b.lire(id);
	assert.equal(d.messages[1].texte, '__Mieux__');
	assert.ok(d.messages[1].modifie);
	t.l.push(message('Inconnu', 'dernier'));
	assert.match((await b.envoyer('forum/modifier', { id: m, texte: 'trop tard' })).erreur, /refuse ce message/);
	const deux = await Promise.all([1, 2].map(n => b.envoyer('forum/sujet', { titre: 'Double', texte: 'clic ' + n })));
	assert.equal(deux.filter(r => r.id).length, 1, 'un seul envoi à la fois');
});

test('les messages partagés se modèrent là-bas, même pour un administrateur', async () => {
	const p = await joueur('Patronne'), t = nouveau('Inconnu', 'À modérer', 'Vilain');
	plusTard();
	const { id } = (await p.lire()).sujets.find(x => x.titre === 'À modérer'), d = await p.lire(id);
	assert.deepEqual([d.admin, d.messages[0].modifiable, d.messages[0].effacable], [true, false, false]);
	for (const [action, corps] of [['forum/effacer', { id: d.messages[0].id }], ['forum/fermer', { id, oui: true }], ['forum/epingler', { id, oui: true }], ['admin/message', { id: d.messages[0].id }]])
		assert.match((await p.envoyer(action, corps)).erreur, /se modère sur le forum d'Eternaltwin/, action);
	const vue = await (await vraiFetch(url + 'api/admin/moderation', { headers: { cookie: p.cookie } })).json();
	assert.deepEqual(vue.messages.filter(m => m.sujet === id).map(m => [m.pseudo, m.relie]), [['Inconnu', true]]);
	await db.exec('UPDATE joueurs SET muet_jusqu = now() + interval \'1 day\' WHERE pseudo = \'Zoe\'');
	assert.match((await (await joueur('Zoe')).envoyer('forum/repondre', { id, texte: 'x' })).erreur, /retiré la parole/);
	assert.equal(t.l.length, 1);
});

test('un ancien sujet continue là-bas, et reste si sa suite est supprimée', async () => {
	const b = await joueur('Denis');
	const id = await db.val('INSERT INTO forum_sujets (titre, joueur, epingle, dernier) VALUES (\'Vieux\', $1, TRUE, now() - interval \'9 days\') RETURNING id', a.id);
	await db.exec('INSERT INTO forum_messages (sujet, joueur, texte, cree) VALUES ($1, $2, \'Avant\', now() - interval \'9 days\')', id, a.id);
	plusTard();
	assert.deepEqual(await b.envoyer('forum/repondre', { id, texte: 'Après' }), { page: 1 });
	plusTard();
	const l = (await b.lire()).sujets.filter(x => x.titre === 'Vieux');
	assert.equal(l.length, 1, 'pas de double');
	assert.deepEqual([l[0].id, l[0].joueur, l[0].epingle, l[0].reponses], [id, a.id, true, 1]);
	sujets = sujets.filter(t => t.title !== 'Vieux');
	plusTard();
	const d = await b.lire(id);
	assert.deepEqual([d.messages.map(m => m.texte), d.sujet.url], [['Avant'], null]);
});

test('pages du forum partagé', async () => {
	nouveau('Sans compte', 'Page', 'Bonjour à tous');
	plusTard();
	const { id } = (await a.lire()).sujets.find(x => x.titre === 'Page'), refus = await joueur('Refus');
	for (const [q, j, attendu] of [['', a, /Nouveau sujet.*Sans compte.*Forum partagé avec Eternaltwin/s], ['?t=' + id, a, /Sans compte.*Bonjour à tous.*Votre réponse.*Forum partagé/s],
		['?t=' + id, refus, /Reconnectez-vous\s+en acceptant.*Bonjour à tous/s], ['?nouveau', refus, /Reconnectez-vous/], ['?t=' + id, null, /Connectez-vous\s+pour écrire/]]) {
		const p = await ouvrirPage({ url }, 'forum' + q, j);
		for (let i = 0; i < 200 && !attendu.test(p.d.body.textContent); i++) await new Promise(r => setTimeout(r, 10));
		assert.match(p.d.body.textContent, attendu, q);
		assert.deepEqual(p.erreurs, [], q);
	}
	globalThis.fetch = vraiFetch;
});

test('Eternaltwin en panne : on lit toujours, et l\'erreur est claire', async t => {
	t.mock.method(console, 'error', () => { });
	const avant = (await a.lire()).sujets.length, e = await joueur('Emile');
	panne = true;
	plusTard();
	assert.equal((await a.lire()).sujets.length, avant);
	assert.match((await e.envoyer('forum/sujet', { titre: 'Panne', texte: 'x' })).erreur, /ne répond pas/);
	panne = false;
	const p = await joueur('perdu');
	faux.sansForum.add('perdu');
	assert.match((await p.envoyer('forum/sujet', { titre: 'Perdu', texte: 'x' })).erreur, /reconnectez-vous.*Copiez/);
	assert.equal((await p.lire()).sansAcces, true, 'jeton oublié');
});

test('mise en forme : du Marktwin à l\'aller, du HTML au retour', () => {
	assert.equal(toMarktwin('**a** //b// snake_case :lol: [x]\n> cité\n> encore\n## Titre\nhttp://x.fr/a_b//c'),
		'**a** _b_ snake\\_case \\:lol: \\[x]\n[quote]cité\nencore[/quote]\n**Titre**\nhttp://x.fr/a\\_b//c');
	assert.equal(fromHtml('<p>Un<br />\ndeux</p><ul><li>a</li><li>b</li></ul><blockquote><span class="mkt-quoteauthor">Bob</span>x</blockquote>'), 'Un\ndeux\n• a\n• b\n> Bob a écrit :\n> x');
	assert.equal(fromHtml('<a href="https://x.fr/?a=1&amp;b=2">ici</a> <a href="javascript:alert(1)">là</a> <span class="mkt-icon mkt-icon-hordes-smile"></span> <b>pas fermé'), 'ici (https://x.fr/?a=1&b=2) là :) **pas fermé**');
	assert.equal(fromHtml('&lt;b&gt; &amp;amp; &#233;&#xD800;<!-- <b> -->'), '<b> &amp; é');
});
