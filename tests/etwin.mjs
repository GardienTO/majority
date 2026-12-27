// Majority réglé comme par Katal, devant un Eternaltwin réduit à la connexion : le code est le nom du compte
import { createHash } from 'node:crypto';
import http from 'node:http';
import net from 'node:net';
import { PGlite } from '@electric-sql/pglite';

const portLibre = () => new Promise(ok => {
	const s = net.createServer().listen(0, '127.0.0.1', () => {
		const { port } = s.address();
		s.close(() => ok(port));
	});
});
export const [port, wssPort, etwinPort] = [await portLibre(), await portLibre(), await portLibre()];
export const uuid = nom => createHash('md5').update(nom).digest('hex').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
export const reglages = {
	PORT: String(port), WSS_PORT: String(wssPort), HOST: '127.0.0.1', SELF_URL: `http://127.0.0.1:${port}/majority`, DATABASE_URL: 'postgres://personne@127.0.0.1:1/rien',
	ETERNALTWIN_URL: `http://127.0.0.1:${etwinPort}`, ETERNALTWIN_CLIENT_ID: 'majority@clients', ETERNALTWIN_CLIENT_SECRET: 'secret', MAJORITY_ETWIN_API: '', MAJORITY_ETWIN_FORUM: process.env.MAJORITY_ETWIN_FORUM ?? '',
	MAJORITY_ADMINS: uuid('Patronne'), MAJORITY_CONNEXION_LOCALE: '',
};
Object.assign(process.env, reglages);
export const { closeDb, db, migrate, usePglite } = await import('../server/core/db.mjs');
const { startServer } = await import('../server/server.mjs');
export const url = reglages.SELF_URL + '/';

// Un test peut lui ajouter un forum : (méthode, chemin, nom, corps) -> [statut, réponse]
export const faux = { forum: null, sansForum: new Set() };
const eternaltwin = http.createServer(async (req, res) => {
	let corps = '';
	for await (const c of req) corps += c;
	const jeton = req.headers.authorization?.replace('Bearer ', '');
	const nom = jeton && decodeURIComponent(jeton);
	const [statut, reponse] = faux.forum && req.url.startsWith('/api/v1/forum/') ? faux.forum(req.method, req.url.slice(14), nom, corps && JSON.parse(corps)) : req.url === '/oauth/token' && jeton === 'Basic ' + Buffer.from('majority@clients:secret').toString('base64') && JSON.parse(corps).code !== 'refuse'
		? [200, { access_token: encodeURIComponent(JSON.parse(corps).code) }]
		: req.url === '/api/v1/auth/self' ? [200, { type: 'AccessToken', user: { id: uuid(nom), display_name: { current: { value: nom.split('#')[0] } } }, scopes: { forum_write: !!faux.forum && !faux.sansForum.has(nom) } }] : [401, {}];
	res.writeHead(statut, { 'Content-Type': 'application/json' }).end(JSON.stringify(reponse));
});
export async function lancer() {
	usePglite(await PGlite.create());
	await migrate();
	await new Promise(ok => eternaltwin.listen(etwinPort, '127.0.0.1', ok));
	const s = await startServer();
	return async () => {
		await s.close();
		await closeDb();
		eternaltwin.closeAllConnections();
		eternaltwin.close();
	};
}

const cookieDe = r => r.headers.getSetCookie().findLast(c => /^majority_session=./.test(c))?.split(';')[0];
export async function partir(q = '') {
	const r = await fetch(url + 'auth/etwin' + q, { redirect: 'manual' });
	const cible = new URL(r.headers.get('location')), cookie = cookieDe(r);
	return { cible, cookie, revenir: (q, c = cookie) => fetch(`${url}auth/etwin?` + new URLSearchParams({ state: cible.searchParams.get('state'), ...q }), { headers: { cookie: c }, redirect: 'manual' }) };
}
export async function entrer(code) {
	const r = await (await partir()).revenir({ code });
	return { statut: r.status, vers: r.headers.get('location'), cookie: cookieDe(r), compte: await db.one('SELECT id, pseudo FROM joueurs WHERE etwin_id = $1', uuid(code)) };
}
