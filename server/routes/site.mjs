// Pages construites par Vite (public/), complétées ici par la barre du joueur
import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { BASE, ETERNALTWIN, ROOT, siteUrl } from '../config.mjs';
import { HttpError } from '../core/errors.mjs';
import { avatarUrl, isAdmin } from '../game/players.mjs';
import { agenda, nouvelles } from '../game/rendezvous.mjs';
import { FERMETURE, settings } from '../game/settings.mjs';
import { attendu, placeDe } from '../game/salles.mjs';

export const PUBLIC = path.join(ROOT, 'public');
const PAGES = ['play', 'stats', 'ranks', 'bestof', 'rendez-vous', 'forum', 'user', 'admin'];

const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const barre = j => j ? `<li class="points"><a href="ranks" title="Vos points au classement">${j.victoires} point${j.victoires > 1 ? 's' : ''}</a></li>
<li class="moi"><a href="user?id=${j.id}" title="Ma page"><img src="${esc(avatarUrl(j.id, j.avatar))}" alt="" width="24" height="24"> <span>${esc(j.pseudo)}</span></a></li>
${isAdmin(j) ? '<li><a href="admin">Admin</a></li>\n' : ''}<li><a href="#" id="deconnexion">Déconnexion</a></li>`
	: `<li><a href="${ETERNALTWIN ? 'auth/etwin' : './'}">Se connecter</a></li>`;

export function siteRoutes() {
	const r = express.Router();
	const page = nom => async (req, res) => {
		const j = req.joueur;
		if (nom === 'admin' && !isAdmin(j)) throw new HttpError('Cette page n\'existe pas.', 404);
		if (settings.ferme && nom !== 'index' && !isAdmin(j) && !(nom === 'play' && j && placeDe(j.id))) throw new HttpError(settings.raison || FERMETURE, 503);
		const n = j && nom !== 'rendez-vous' ? await nouvelles(j) : 0;
		const html = await fs.readFile(path.join(PUBLIC, nom + '.html'), 'utf8');
		res.set('Cache-Control', 'private, no-cache').type('html')
			.send(html.replace('<!--moi-->', () => barre(j)).replace('<!--rdv-->', n ? ` <b class="pastille" title="Du nouveau pour vos rendez-vous">${n}</b>` : '').replace('<!--annonce-->', () => settings.annonce ? `<p class="annonce">${esc(settings.annonce)}</p>` : ''));
	};
	// En partie, l'accueil ramène au jeu jusqu'à « Quitter » ; sans partie, le jeu ramène au bouton « Je joue ! »
	const aller = (res, adresse) => res.set('Cache-Control', 'no-store').redirect(BASE + adresse);
	r.get('/', (req, res, next) => req.joueur && placeDe(req.joueur.id) ? aller(res, 'play') : next());
	r.get('/play', async (req, res, next) => req.joueur && !await attendu(req.joueur.id) ? aller(res, '') : next());
	r.get('/', page('index'));
	for (const p of PAGES) r.get('/' + p, page(p));
	// Fichier d'agenda : ouvert par l'agenda du téléphone ou de l'ordinateur
	r.get('/rendez-vous/:nom', async (req, res, next) => {
		const id = /^majority-(\d{1,9})\.ics$/.exec(req.params.nom)?.[1];
		if (!id) return next();
		res.set({ 'Cache-Control': 'private, no-cache', 'Content-Disposition': `inline; filename="${req.params.nom}"` }).type('text/calendar; charset=utf-8').send(await agenda(+id, siteUrl(req)));
	});
	// Adresse d'origine des fiches
	r.get('/user/:id', (req, res) => res.redirect(BASE + 'user?' + new URLSearchParams({ id: req.params.id })));
	r.use('/assets', express.static(path.join(PUBLIC, 'assets'), { immutable: true, maxAge: '1y', index: false }));
	r.use(express.static(PUBLIC, { index: false, maxAge: '1h' }));
	return r;
}
