// Connexion avec Eternaltwin, réglages écrits par Katal : adresse publique, sous-dossier et port du WebSocket
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import WebSocket from 'ws';

const portLibre = () => new Promise(ok => {
	const s = net.createServer().listen(0, '127.0.0.1', () => {
		const { port } = s.address();
		s.close(() => ok(port));
	});
});
const [port, wssPort, etwinPort] = [await portLibre(), await portLibre(), await portLibre()];
const uuid = nom => createHash('md5').update(nom).digest('hex').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
const reglages = {
	PORT: String(port), WSS_PORT: String(wssPort), HOST: '127.0.0.1', SELF_URL: `http://127.0.0.1:${port}/majority`, DATABASE_URL: 'postgres://personne@127.0.0.1:1/rien',
	ETERNALTWIN_URL: `http://127.0.0.1:${etwinPort}`, ETERNALTWIN_CLIENT_ID: 'majority@clients', ETERNALTWIN_CLIENT_SECRET: 'secret', MAJORITY_ETWIN_API: '',
	MAJORITY_ADMINS: uuid('Patronne'), MAJORITY_CONNEXION_LOCALE: '',
};
Object.assign(process.env, reglages);
const { closeDb, db, migrate, usePglite } = await import('../server/core/db.mjs');
const { startServer } = await import('../server/server.mjs');
const url = reglages.SELF_URL + '/';

// Eternaltwin réduit à la connexion : le code est le nom du compte
const eternaltwin = http.createServer(async (req, res) => {
	let corps = '';
	for await (const c of req) corps += c;
	const jeton = req.headers.authorization?.replace('Bearer ', '');
	const [statut, reponse] = req.url === '/oauth/token' && jeton === 'Basic ' + Buffer.from('majority@clients:secret').toString('base64') && JSON.parse(corps).code !== 'refuse'
		? [200, { access_token: encodeURIComponent(JSON.parse(corps).code) }]
		: req.url === '/api/v1/auth/self' ? [200, { type: 'AccessToken', user: { id: uuid(decodeURIComponent(jeton)), display_name: { current: { value: decodeURIComponent(jeton).split('#')[0] } } } }] : [401, {}];
	res.writeHead(statut, { 'Content-Type': 'application/json' }).end(JSON.stringify(reponse));
});
let s;
before(async () => {
	usePglite(await PGlite.create());
	await migrate();
	await new Promise(ok => eternaltwin.listen(etwinPort, '127.0.0.1', ok));
	s = await startServer();
});
after(async () => {
	await s.close();
	await closeDb();
	eternaltwin.close();
});

const cookieDe = r => r.headers.getSetCookie().findLast(c => /^majority_session=./.test(c))?.split(';')[0];
async function partir() {
	const r = await fetch(url + 'auth/etwin', { redirect: 'manual' });
	const cible = new URL(r.headers.get('location')), cookie = cookieDe(r);
	return { cible, cookie, revenir: (q, c = cookie) => fetch(`${url}auth/etwin?` + new URLSearchParams({ state: cible.searchParams.get('state'), ...q }), { headers: { cookie: c }, redirect: 'manual' }) };
}
async function entrer(code) {
	const r = await (await partir()).revenir({ code });
	return { statut: r.status, vers: r.headers.get('location'), cookie: cookieDe(r), compte: await db.one('SELECT id, pseudo FROM joueurs WHERE etwin_id = $1', uuid(code)) };
}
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
	const lancer = plus => {
		const { status, stderr } = spawnSync(process.execPath, [path.join(import.meta.dirname, '../server/index.mjs')], { env: { ...process.env, ...plus }, encoding: 'utf8', timeout: 20000 });
		assert.equal(status, 1);
		return stderr;
	};
	for (const nom of ['ETERNALTWIN_URL', 'ETERNALTWIN_CLIENT_ID', 'ETERNALTWIN_CLIENT_SECRET', 'DATABASE_URL', 'SELF_URL']) assert.match(lancer({ [nom]: '' }), new RegExp(`${nom} est obligatoire`));
	const https = { SELF_URL: 'https://majority.example' };
	assert.match(lancer({ ...https, MAJORITY_CONNEXION_LOCALE: 'true' }), /refusée en https/);
	assert.match(lancer({ ...https, ETERNALTWIN_CLIENT_SECRET: 'dev_secret' }), /refusé en https/);
	assert.match(lancer({ MAJORITY_ADMINS: 'Alice' }), /ids Eternaltwin attendus/);
	assert.match(lancer({}), /base de données inaccessible/);
});
