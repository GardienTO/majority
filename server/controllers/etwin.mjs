// Connexion avec Eternaltwin (OAuth 2) : aller avec un « state », retour avec un code échangé contre le compte
import crypto from 'node:crypto';
import { BASE, ETERNALTWIN, siteUrl } from '../config.mjs';
import { db } from '../core/db.mjs';
import { HttpError } from '../core/errors.mjs';
import { request } from '../core/eternaltwin.mjs';
import { COOKIE, createSession, readSession } from '../core/session.mjs';
import { createPlayer } from '../game/players.mjs';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const SCOPE = ETERNALTWIN?.forum ? 'base forum:write' : 'base';

async function account(code) {
	try {
		const { access_token } = await request('oauth/token', {
			authorization: 'Basic ' + Buffer.from(`${ETERNALTWIN.client}:${ETERNALTWIN.secret}`).toString('base64'),
			body: { code: String(code), grant_type: 'authorization_code' },
		});
		const self = await request('api/v1/auth/self', { token: access_token });
		if (self.type !== 'AccessToken' || !UUID.test(self.user?.id)) throw new Error('réponse inattendue');
		// Le jeton n'est gardé que si le joueur a accepté l'écriture sur le forum
		return { id: self.user.id, name: self.user.display_name?.current?.value ?? '', acces: ETERNALTWIN.forum && self.scopes?.forum_write ? access_token : undefined };
	} catch (e) {
		console.error('Majority : Eternaltwin :', e.message);
		throw new HttpError('Eternaltwin a refusé la connexion ou ne répond pas : réessayez dans un moment.', 502);
	}
}

async function accountPlayer({ id, name }) {
	for (let tries = 3; ; tries--) {
		const j = await db.one('SELECT id, banni FROM joueurs WHERE etwin_id = $1', id);
		if (j) return j;
		// Déjà pris : le même compte, ou le même pseudo, vient d'arriver par une autre demande
		await createPlayer(name, id).catch(e => { if (e.code !== '23505' || !tries) throw e; });
	}
}

async function login(req, res) {
	const state = crypto.randomBytes(16).toString('hex');
	// Demandée depuis le forum, la connexion y ramène
	const { forum } = req.query, vers = forum === undefined ? 'play' : /^[1-9]\d{0,8}$/.test(forum) ? 'forum?t=' + forum : 'forum';
	await createSession(req, res, { donnees: { state, vers } });
	res.redirect(`${ETERNALTWIN.uri}oauth/authorize?` + new URLSearchParams({ response_type: 'code', client_id: ETERNALTWIN.client, redirect_uri: siteUrl(req) + 'auth/etwin', scope: SCOPE, state }));
}

async function comeBack(req, res) {
	const { code, state, error } = req.query;
	const { state: expected, vers = 'play' } = (await readSession(req.cookies[COOKIE]))?.donnees ?? {};
	if (!expected || expected !== state) throw new HttpError('La demande de connexion a expiré : recommencez.');
	if (error !== undefined) throw new HttpError('Connexion avec Eternaltwin annulée.');
	const compte = await account(code);
	const j = await accountPlayer(compte);
	if (j.banni) throw new HttpError('Ce compte a été banni.', 403);
	await createSession(req, res, { joueur: j.id, donnees: { acces: compte.acces } });
	res.redirect(BASE + vers);
}

export async function etwin(req, res) {
	if (!ETERNALTWIN) throw new HttpError('La connexion avec Eternaltwin n\'est pas configurée sur ce serveur.', 404);
	await (req.query.code === undefined && req.query.error === undefined ? login : comeBack)(req, res);
}
