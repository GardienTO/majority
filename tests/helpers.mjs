import { PGlite } from '@electric-sql/pglite';
import WebSocket from 'ws';

process.env.MAJORITY_CONNEXION_LOCALE = 'true';
process.env.HOST = '127.0.0.1';
process.env.MAJORITY_ADMINS = 'chef';
for (const nom of ['SELF_URL', 'WSS_PORT', 'ETERNALTWIN_URL']) process.env[nom] = '';
const { RULES } = await import('../server/config.mjs');
const { usePglite, db, closeDb, migrate } = await import('../server/core/db.mjs');
const { importData } = await import('../server/game/questions.mjs');
const { startServer } = await import('../server/server.mjs');
export { RULES, db };

export const pause = ms => new Promise(r => setTimeout(r, ms));
export async function jusqua(condition, quoi, ms = 15000) {
	for (const fin = Date.now() + ms; Date.now() < fin; await pause(5)) {
		const r = await condition();
		if (r) return r;
	}
	throw new Error('trop long : ' + quoi);
}

// Un joueur branché : garde tous les messages reçus, lots dépliés
export class Ligne {
	constructor(url, cookie) {
		this.messages = [];
		this.ws = new WebSocket(url.replace('http', 'ws') + 'ws', { headers: { cookie, origin: url.slice(0, -1) } });
		this.ws.on('error', e => this.erreur = e);
		this.ws.on('close', () => this.fermee = true);
		const lire = m => m[0] === 3 ? m[1].forEach(lire) : (this.messages.push(m), this.surMessage?.(m));
		this.ws.on('message', b => lire(JSON.parse(b)));
	}
	tous(type) { return this.messages.filter(m => m[0] === type); }
	dernier(type) { return this.tous(type).at(-1); }
	recu(type, test = () => true) { return jusqua(() => this.tous(type).find(test), 'message ' + type); }
	envoyer(...m) { this.ws.send(JSON.stringify(m)); }
	fermer() { this.ws.close(); }
}

// Un serveur neuf sur une base en mémoire
export async function launchServer(regles) {
	Object.assign(RULES, { renfort: 100, renfortRdv: 200, patience: 150, patienceMax: 600 }, regles);
	usePglite(await PGlite.create());
	await migrate();
	await importData();
	const s = await startServer(0);
	const url = `http://127.0.0.1:${s.port}/`;
	const joueur = async pseudo => {
		const r = await fetch(url + 'api/connexion-locale', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Majority': '1' }, body: JSON.stringify({ pseudo }) });
		const cookie = r.headers.getSetCookie().find(c => /^majority_session=./.test(c)).split(';')[0];
		return {
			pseudo, cookie,
			id: await db.val('SELECT id FROM joueurs WHERE pseudo = $1', pseudo),
			page: async nom => (await (await fetch(url + 'api/page/' + nom, { headers: { cookie } })).json()).donnees,
			ligne: () => new Ligne(url, cookie),
			// Réponse et statut d'une action, ou d'une lecture sans corps
			async demander(chemin, corps) {
				const r = await fetch(url + chemin, { redirect: 'manual', ...corps && { method: 'POST', body: JSON.stringify(corps) }, headers: { cookie, 'Content-Type': 'application/json', 'X-Majority': '1' } });
				const texte = await r.text();
				return { statut: r.status, texte, ...texte.startsWith('{') && JSON.parse(texte) };
			},
		};
	};
	return { url, joueur, async fermer() { await s.close(); await closeDb(); } };
}
