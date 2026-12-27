import express from 'express';
import { BASE, ETERNALTWIN, LOCAL_LOGIN, RULES } from '../config.mjs';
import { db } from '../core/db.mjs';
import { HttpError } from '../core/errors.mjs';
import { createSession, closeSession } from '../core/session.mjs';
import { etwin } from '../controllers/etwin.mjs';
import { ADMIN, VUES } from '../game/admin.mjs';
import { FORUM, forumPage } from '../game/forum.mjs';
import { setAvatar, createPlayer, isAdmin, avatarImage, playerPage } from '../game/players.mjs';
import { RENDEZVOUS, pageRendezvous, prochain, resume } from '../game/rendezvous.mjs';
import { FERMETURE, settings } from '../game/settings.mjs';
import { inscrire, joueursEnLigne, placeDe } from '../game/salles.mjs';

const PAR_PAGE = 20;
const entier = v => /^-?\d{1,9}$/.test(v) ? +v : NaN;
const numero = (v, max) => Math.min(Math.max(1, entier(v) || 1), max);

async function pageClassement({ page, user }) {
	const total = await db.val('SELECT COUNT(*)::int FROM joueurs WHERE parties > 0 AND NOT banni');
	const pages = Math.max(1, Math.ceil(total / PAR_PAGE));
	let p = numero(page, pages), cherche = null;
	if (user) {
		cherche = await db.one(`SELECT id, rang FROM (SELECT id, pseudo, ROW_NUMBER() OVER (ORDER BY victoires DESC, parties, id)::int AS rang
			FROM joueurs WHERE parties > 0 AND NOT banni) t WHERE LOWER(pseudo) = LOWER($1)`, String(user).trim());
		if (cherche) p = Math.ceil(cherche.rang / PAR_PAGE);
	}
	const debut = (p - 1) * PAR_PAGE;
	const joueurs = await db.all('SELECT id, pseudo, victoires, parties FROM joueurs WHERE parties > 0 AND NOT banni ORDER BY victoires DESC, parties, id LIMIT $1 OFFSET $2', PAR_PAGE, debut);
	return { page: p, pages, debut, joueurs, trouve: cherche?.id ?? null, introuvable: !!user && !cherche };
}

async function pageBetisier({ page }) {
	const pages = Math.max(1, Math.ceil(await db.val('SELECT COUNT(*)::int FROM betisier') / PAR_PAGE));
	const p = numero(page, pages);
	return { page: p, pages, questions: await db.all('SELECT question, reponses, votes, rires, archive, le FROM betisier ORDER BY archive, le DESC, id DESC LIMIT $1 OFFSET $2', PAR_PAGE, (p - 1) * PAR_PAGE) };
}

const PAGES = {
	index: async () => ({ rdv: await prochain(), joueurs: RULES.joueurs, joueursMax: RULES.joueursMax, vies: RULES.vies - 1, moutons: RULES.moutons, attente: RULES.attente / 1000, enLigne: joueursEnLigne(), ferme: settings.ferme ? settings.raison || FERMETURE : null }),
	play: () => null,
	stats: req => req.joueur && playerPage(req.joueur, req.joueur.id),
	user: req => playerPage(req.joueur, entier(req.query.id)),
	ranks: req => pageClassement(req.query),
	bestof: req => pageBetisier(req.query),
	'rendez-vous': req => pageRendezvous(req.joueur),
	forum: req => forumPage(req.joueur, { t: req.query.t === undefined ? undefined : entier(req.query.t), p: entier(req.query.p) }),
};

export function apiRoutes() {
	const r = express.Router();
	r.use((req, res, next) => {
		if (req.method === 'POST') {
			// En-tête à nous : un formulaire d'un autre site ne peut pas l'envoyer
			if (req.get('X-Majority') !== '1') throw new HttpError('Requête refusée.', 403);
			res.set('Cache-Control', 'no-store');
		}
		next();
	});
	r.use(express.json({ limit: '100kb' }));

	r.get('/auth/etwin', etwin);
	r.post('/api/connexion-locale', async (req, res) => {
		if (!LOCAL_LOGIN) throw new HttpError('Connexion locale désactivée.', 404);
		const nom = String(req.body?.pseudo ?? '').trim();
		if (!/^[\p{L}\p{N}_ -]{2,20}$/u.test(nom)) throw new HttpError('Pseudo : de 2 à 20 lettres ou chiffres.');
		const j = await db.one('SELECT id, etwin_id, banni FROM joueurs WHERE LOWER(pseudo) = LOWER($1)', nom);
		if (j?.etwin_id) throw new HttpError('Ce pseudo appartient à un compte Eternaltwin.');
		if (j?.banni) throw new HttpError('Ce compte a été banni.', 403);
		await createSession(req, res, { joueur: j?.id ?? await createPlayer(nom) });
		res.json({ ok: true });
	});
	r.post('/api/deconnexion', async (req, res) => {
		await closeSession(req, res);
		res.json({ ok: true });
	});
	// Site fermé : seuls les administrateurs entrent, mais une partie commencée peut se terminer
	r.use((req, res, next) => {
		if (settings.ferme && req.path.startsWith('/api/') && !isAdmin(req.joueur) && req.path !== '/api/page/index'
			&& !(req.path === '/api/page/play' && req.joueur && placeDe(req.joueur.id))) throw new HttpError(settings.raison || FERMETURE, 503);
		next();
	});
	const membre = req => {
		if (!req.joueur) throw new HttpError('Connectez-vous pour continuer.', 403);
		return req.joueur;
	};
	r.get('/avatar/:id', async (req, res) => {
		const image = await avatarImage(entier(req.params.id) || 0);
		if (!image) throw new HttpError('Pas d\'avatar.', 404);
		res.type('image/jpeg').set('Cache-Control', 'public, max-age=31536000, immutable').send(Buffer.from(image));
	});
	r.post('/api/avatar', async (req, res) => {
		await setAvatar(membre(req).id, req.body?.image ?? null);
		res.json({ ok: true });
	});
	for (const [nom, f] of Object.entries(FORUM)) r.post('/api/forum/' + nom, async (req, res) => res.json(await f(membre(req), req.body ?? {})));
	r.get('/api/rendez-vous', async (req, res) => res.set('Cache-Control', 'no-store').json(await resume(req.joueur)));
	for (const [nom, f] of Object.entries(RENDEZVOUS)) r.post('/api/rendez-vous/' + nom, async (req, res) => res.json(await f(membre(req), req.body ?? {})));

	const admin = req => {
		if (!isAdmin(req.joueur)) throw new HttpError('Réservé à l\'administration.', 403);
		return req.joueur;
	};
	r.get('/api/admin/:vue', async (req, res) => {
		admin(req);
		if (!Object.hasOwn(VUES, req.params.vue)) throw new HttpError('Page inconnue.', 404);
		const { q, filtre, tri, id, p } = req.query;
		res.set('Cache-Control', 'no-store').json(await VUES[req.params.vue]({ q, filtre, tri, id: entier(id), p: entier(p) }));
	});
	for (const [nom, f] of Object.entries(ADMIN)) r.post('/api/admin/' + nom, async (req, res) => res.json(await f(admin(req), req.body ?? {})));

	r.post('/api/jouer', async (req, res) => {
		if (!req.joueur) throw new HttpError('Connectez-vous pour jouer.', 403);
		const { rdv } = req.body ?? {};
		if (rdv !== undefined && (!Number.isInteger(rdv) || rdv < 1 || rdv > 2 ** 31 - 1)) throw new HttpError('Ce rendez-vous n\'existe pas (ou plus).', 404);
		await inscrire(req.joueur, rdv);
		res.json({ ok: true });
	});
	r.get('/api/page/:nom', async (req, res) => {
		res.set('Cache-Control', 'no-store');
		if (!Object.hasOwn(PAGES, req.params.nom)) throw new HttpError('Page inconnue.', 404);
		res.json({
			base: BASE, etwin: !!ETERNALTWIN, locale: LOCAL_LOGIN,
			moi: req.joueur && { id: req.joueur.id, pseudo: req.joueur.pseudo, victoires: req.joueur.victoires },
			donnees: await PAGES[req.params.nom](req),
		});
	});
	return r;
}
