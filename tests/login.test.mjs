// Connexion avec Eternaltwin, réglages écrits par Katal : adresse publique, sous-dossier et port du WebSocket
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { after, before, test } from 'node:test';
import WebSocket from 'ws';
import { db, entrer, lancer, partir, port, reglages, url, uuid, wssPort } from './etwin.mjs';

let fermer;
before(async () => { fermer = await lancer(); });
after(() => fermer());

const nombre = () => db.val('SELECT COUNT(*)::int FROM joueurs');

test('Eternaltwin est la seule entrée', async () => {
	const { cible } = await partir();
	assert.equal(cible.origin + cible.pathname, reglages.ETERNALTWIN_URL + '/oauth/authorize');
	assert.deepEqual(['client_id', 'redirect_uri', 'scope'].map(k => cible.searchParams.get(k)), ['majority@clients', url + 'auth/etwin', 'base']);
	const r = await fetch(url + 'api/connexion-locale', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Majority': '1' }, body: '{"pseudo":"intrus"}' });
	assert.equal(r.status, 404);
	assert.equal(await nombre(), 0);
});

test('un compte Eternaltwin est un joueur, toujours le même', async () => {
	const a = await entrer('Alice');
	assert.deepEqual([a.statut, a.vers, a.compte.pseudo], [302, '/majority/play', 'Alice']);
	assert.equal((await entrer('Alice')).compte.id, a.compte.id);
	assert.equal((await entrer('Alice#2')).compte.pseudo, 'Alice2', 'pseudo déjà pris');
	const avant = await nombre();
	const l = await Promise.all(Array.from({ length: 4 }, () => entrer('Jumeau')));
	assert.deepEqual([new Set(l.map(x => x.compte.id)).size, await nombre()], [1, avant + 1]);
	const h = await Promise.all(['Homonyme#1', 'Homonyme#2', 'Homonyme#3'].map(entrer));
	assert.deepEqual(h.map(x => x.statut), [302, 302, 302]);
	assert.equal(new Set(h.map(x => x.compte.pseudo)).size, 3);
});

test('retours refusés', async () => {
	const avant = await nombre(), p = await partir(), autre = await partir();
	assert.equal((await p.revenir({ code: 'Bob', state: 'x' })).status, 400, 'state inventé');
	assert.equal((await p.revenir({ code: 'Bob' }, autre.cookie)).status, 400, 'state d\'un autre visiteur');
	assert.equal((await p.revenir({ code: 'Bob' }, '')).status, 400, 'sans cookie');
	assert.equal((await p.revenir({ error: 'access_denied' })).status, 400);
	assert.equal((await p.revenir({ code: 'refuse' })).status, 502);
	assert.equal(await nombre(), avant);
	assert.equal((await p.revenir({ code: 'Bob' })).status, 302);
	assert.equal((await p.revenir({ code: 'Bob' })).status, 400, 'un retour ne sert qu\'une fois');
	const b = await entrer('Banni');
	await db.exec('UPDATE joueurs SET banni = TRUE WHERE id = $1', b.compte.id);
	assert.equal((await entrer('Banni')).statut, 403);
});

test('MAJORITY_ADMINS nomme les administrateurs par leur id', async () => {
	const ouvrir = async nom => (await fetch(url + 'admin', { headers: { cookie: (await entrer(nom)).cookie } })).status;
	assert.deepEqual([await ouvrir('Patronne'), await ouvrir('Patronne#2')], [200, 404]);
});

test('WebSocket sur son propre port, depuis le site seulement', async () => {
	const { cookie } = await entrer('Alice');
	const ouvrir = (origin, c = cookie) => new Promise(ok => {
		const w = new WebSocket(`ws://127.0.0.1:${wssPort}/majority/ws`, { headers: { cookie: c, origin } });
		w.on('open', () => { w.close(); ok(true); });
		w.on('error', () => ok(false));
	});
	assert.deepEqual([await ouvrir(`http://127.0.0.1:${port}`), await ouvrir('https://ailleurs.example'), await ouvrir(`http://127.0.0.1:${port}`, '')], [true, false, false]);
	assert.equal((await fetch(`http://127.0.0.1:${wssPort}/majority/`)).status, 426);
});

test('le serveur ne démarre pas sans ses réglages', () => {
	const demarrer = plus => {
		const { status, stderr } = spawnSync(process.execPath, [path.join(import.meta.dirname, '../server/index.mjs')], { env: { ...process.env, ...plus }, encoding: 'utf8', timeout: 20000 });
		assert.equal(status, 1);
		return stderr;
	};
	for (const nom of ['ETERNALTWIN_URL', 'ETERNALTWIN_CLIENT_ID', 'ETERNALTWIN_CLIENT_SECRET', 'DATABASE_URL', 'SELF_URL']) assert.match(demarrer({ [nom]: '' }), new RegExp(`${nom} est obligatoire`));
	const https = { SELF_URL: 'https://majority.example' };
	assert.match(demarrer({ ...https, MAJORITY_CONNEXION_LOCALE: 'true' }), /refusée en https/);
	assert.match(demarrer({ ...https, ETERNALTWIN_CLIENT_SECRET: 'dev_secret' }), /refusé en https/);
	assert.match(demarrer({ MAJORITY_ADMINS: 'Alice' }), /ids Eternaltwin attendus/);
	assert.match(demarrer({}), /base de données inaccessible/);
});
