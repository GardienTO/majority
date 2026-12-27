import express from 'express';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import { BASE, SECURE } from './config.mjs';
import { HttpError } from './core/errors.mjs';
import { COOKIE, readSession, extendSession } from './core/session.mjs';
import { presentPlayer } from './game/players.mjs';
import { apiRoutes } from './routes/api.mjs';
import { siteRoutes } from './routes/site.mjs';

const SECURITE = {
	'X-Content-Type-Options': 'nosniff',
	'Referrer-Policy': 'same-origin',
	'X-Frame-Options': 'SAMEORIGIN',
	'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; connect-src 'self' ws: wss:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'",
	'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
};
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const pageErreur = msg => '<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="darkreader-lock"><meta name="color-scheme" content="only light"><meta name="viewport" content="width=device-width"><title>Majority</title>'
	+ '<style>body{font:11pt Trebuchet MS,Arial,sans-serif;background:#ebebeb;color:#424242;text-align:center;padding-top:15vh}a{color:#2d89c5}</style></head>'
	+ `<body><p>${esc(msg)}</p><p><a href="${esc(BASE)}">Retour à Majority</a></p></body></html>`;

// Joueur de la session, ou null
export async function playerOf(req, res) {
	const s = await readSession(req.cookies?.[COOKIE]);
	if (!s?.joueur) return null;
	if (res) await extendSession(req, res, s);
	const j = await presentPlayer(s.joueur);
	return j && Object.assign(j, { acces: s.donnees.acces });
}

export function createApp() {
	const app = express();
	app.disable('x-powered-by');
	app.set('trust proxy', 'loopback, linklocal, uniquelocal');
	app.set('query parser', 'simple');
	app.use((req, res, next) => {
		res.set(SECURITE);
		if (SECURE) res.set('Strict-Transport-Security', 'max-age=15552000');
		next();
	});
	app.use(compression());
	app.use(cookieParser());

	const site = express.Router();
	site.use(async (req, res, next) => {
		// Images et scripts : inutile de lire la session
		if (!/^\/(assets|img|avatar)\//.test(req.path)) req.joueur = await playerOf(req, res);
		next();
	});
	site.use(apiRoutes());
	site.use(siteRoutes());
	app.use(BASE, site);
	if (BASE !== '/') app.get('/', (req, res) => res.redirect(BASE));

	app.use((req, res) => { throw new HttpError('Cette page n\'existe pas.', 404); });
	app.use((err, req, res, next) => {
		if (res.headersSent) return next(err);
		const status = err instanceof HttpError || err.status >= 400 && err.status < 500 ? err.status : 500;
		if (status === 500) console.error('Majority :', err.stack || err);
		const msg = err instanceof HttpError ? err.message : status === 500 ? 'Erreur du serveur.' : 'Requête invalide.';
		res.status(status).set('Cache-Control', 'no-store');
		if (req.method === 'POST' || req.path.startsWith(BASE + 'api/')) res.json({ erreur: msg });
		else res.type('html').send(pageErreur(msg));
	});
	return app;
}
