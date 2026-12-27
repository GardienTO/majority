// Forum : lisible par tous, écrit par les joueurs, modéré par les administrateurs
import { db, transaction } from '../core/db.mjs';
import { HttpError } from '../core/errors.mjs';
import { CODE, aTirage } from '../../src/js/common/dice.js';
import { lancer } from './dice.mjs';
import { LINKED, etEdit, etNewThread, etReply, freshList, freshThread, sectionUrl, threadUrl } from './etforum.mjs';
import { avatarUrl, isAdmin } from './players.mjs';
import { settings } from './settings.mjs';

const PAR_LISTE = 30, PAR_SUJET = 20;
const TITRE_MAX = 60, TEXTE_MAX = 4000;

const REGLEMENT = {
	id: -1, titre: 'Règles générales du forum', epingle: true, ferme: true,
	texte: 'Bienvenue sur le forum de Majority !\n\nRacontez vos parties, vos questions les plus drôles et vos stratégies de mouton, posez vos questions.\n'
		+ 'Restez courtois, pas de flood, et un sujet par question. La majorité vous remercie :)\n\n'
		+ 'Les questions du jeu viennent de Studio Quiz (Motion Twin et ses joueurs), sous licence CC BY-NC-SA 4.0 : https://creativecommons.org/licenses/by-nc-sa/4.0/deed.fr',
};

export const net = (v, max, lignes) => (typeof v === 'string' ? v : '').replace(/\r\n?/g, '\n')
	.replace(lignes ? /[\p{Cc}\p{Cs}\u202A-\u202E\u2066-\u2069]/gu : /[\p{C}\p{Zl}\p{Zp}]/gu, c => lignes && c === '\n' ? c : ' ').trim().slice(0, max).trim();
// Avec la liaison, un auteur peut n'avoir jamais joué ici
const AUTEUR = t => `COALESCE(j.pseudo, ${t}.auteur, 'Modération')`;
const relie = x => LINKED && !!x?.etwin_id;
const numero = v => {
	if (!Number.isInteger(v) || v < 1 || v > 2 ** 31 - 1) throw new HttpError('Ce message n\'existe pas (ou plus).', 404);
	return v;
};
const dateHeure = d => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' }).format(new Date(d));

// Joueurs cités par @pseudo
async function citations(textes) {
	const noms = [...new Set(textes.flatMap(t => [...t.matchAll(/@([\p{L}\p{N}_-]{2,20})/gu)].map(x => x[1].toLowerCase())))];
	const l = noms.length ? await db.all('SELECT id, pseudo FROM joueurs WHERE LOWER(pseudo) = ANY($1::text[])', noms) : [];
	return Object.fromEntries(l.map(j => [j.pseudo.toLowerCase(), j]));
}

// Tout ce qui existait avant la première visite compte comme lu
async function luAvant(moi) {
	return moi.forum_lu ?? await db.val('UPDATE joueurs SET forum_lu = (SELECT COALESCE(MAX(id), 0) FROM forum_messages) WHERE id = $1 RETURNING forum_lu', moi.id);
}

export async function forumPage(moi, { t, p }) {
	const page = p >= 1 ? p : 0;
	const base = { membre: !!moi, admin: isAdmin(moi), ...LINKED && { section: sectionUrl, sansAcces: !!moi && !moi.acces } };
	return { ...base, ...await (t === undefined ? liste(moi, page || 1) : sujet(moi, t, page)) };
}

async function liste(moi, page) {
	if (LINKED) await freshList();
	const lu = moi ? await luAvant(moi) : 0;
	const pages = Math.max(1, Math.ceil(await db.val('SELECT COUNT(*)::int FROM forum_sujets') / PAR_LISTE));
	page = Math.min(page, pages);
	const l = await db.all(`SELECT s.id, s.titre, s.epingle, s.ferme, s.dernier, s.joueur, ${AUTEUR('s')} AS pseudo, d.pseudo AS dernier_pseudo,
		(SELECT COUNT(*)::int - 1 FROM forum_messages m WHERE m.sujet = s.id) AS reponses,
		(SELECT COUNT(*)::int FROM forum_messages m WHERE m.sujet = s.id AND m.joueur IS DISTINCT FROM $1 AND m.id > GREATEST($2::int, COALESCE(l.dernier, 0))) AS nouveaux
		FROM forum_sujets s LEFT JOIN joueurs j ON j.id = s.joueur
		LEFT JOIN LATERAL (SELECT ${AUTEUR('m')} AS pseudo FROM forum_messages m LEFT JOIN joueurs j ON j.id = m.joueur WHERE m.sujet = s.id ORDER BY m.cree DESC, m.id DESC LIMIT 1) d ON TRUE
		LEFT JOIN forum_lectures l ON l.sujet = s.id AND l.joueur = $1
		ORDER BY s.epingle DESC, s.dernier DESC, s.id DESC LIMIT ${PAR_LISTE} OFFSET $3`, moi?.id ?? 0, lu, (page - 1) * PAR_LISTE);
	if (!moi) for (const s of l) s.nouveaux = 0;
	const { texte, ...regles } = REGLEMENT;
	return { page, pages, sujets: page > 1 ? l : [{ ...regles, reponses: 0, nouveaux: 0, pseudo: 'Modération' }, ...l] };
}

async function sujet(moi, id, page) {
	if (id === REGLEMENT.id) {
		const { texte, ...s } = REGLEMENT;
		return { page: 1, pages: 1, sujet: s, messages: [{ id: 0, pseudo: 'Modération', moderation: true, texte }], citations: {} };
	}
	const lire = () => Number.isInteger(id) && db.one('SELECT id, titre, epingle, ferme, etwin_id FROM forum_sujets WHERE id = $1', id);
	let s = await lire();
	if (relie(s)) {
		await freshThread(s.etwin_id);
		s = await lire();
	}
	if (!s) throw new HttpError('Ce sujet n\'existe pas (ou plus).', 404);
	const lu = moi ? Math.max(await luAvant(moi), await db.val('SELECT dernier FROM forum_lectures WHERE joueur = $1 AND sujet = $2', moi.id, id) ?? 0) : null;
	const total = await db.val('SELECT COUNT(*)::int FROM forum_messages WHERE sujet = $1', id);
	const pages = Math.max(1, Math.ceil(total / PAR_SUJET));
	// Sans page demandée : celle du premier message pas encore lu
	if (!page && moi) {
		const lus = await db.val('SELECT COUNT(*)::int FROM forum_messages WHERE sujet = $1 AND (id <= $2 OR joueur = $3)', id, lu, moi.id);
		page = lus < total && lus > 0 ? Math.floor(lus / PAR_SUJET) + 1 : 1;
	}
	page = Math.min(page || 1, pages);
	const debut = (page - 1) * PAR_SUJET;
	const l = await db.all(`SELECT m.id, m.texte, m.cree, m.modifie, m.joueur, m.etwin_id, ${AUTEUR('m')} AS pseudo, m.joueur IS NULL AND m.auteur IS NULL AS moderation, j.avatar, j.admin, j.victoires
		FROM forum_messages m LEFT JOIN joueurs j ON j.id = m.joueur WHERE m.sujet = $1 ORDER BY m.cree, m.id LIMIT ${PAR_SUJET} OFFSET $2`, id, debut);
	if (moi && l.length) await db.exec(`INSERT INTO forum_lectures (joueur, sujet, dernier) VALUES ($1, $2, $3)
		ON CONFLICT (joueur, sujet) DO UPDATE SET dernier = GREATEST(forum_lectures.dernier, $3)`, moi.id, id, Math.max(...l.map(m => m.id)));
	return {
		page, pages, sujet: { id, titre: s.titre, epingle: s.epingle, ferme: s.ferme, url: relie(s) ? threadUrl(s.etwin_id) : null },
		messages: l.map(({ etwin_id, ...m }, i) => {
			const amoi = !!moi && moi.id === m.joueur, partage = relie({ etwin_id }), libre = amoi && !s.ferme && !aTirage(m.texte);
			return {
				...m, avatar: m.joueur && avatarUrl(m.joueur, m.avatar), premier: debut + i === 0 && !partage, nouveau: !!moi && !amoi && m.id > lu,
				// Là-bas, seul le dernier message d'un sujet se modifie, et rien ne s'efface
				modifiable: partage ? libre && debut + i === total - 1 : libre || isAdmin(moi), effacable: !partage && (libre || isAdmin(moi)),
			};
		}),
		citations: await citations(l.map(m => m.texte)),
	};
}

export function verifierParole(moi) {
	if (moi.muet_jusqu && new Date(moi.muet_jusqu) > new Date()) throw new HttpError(`La modération vous a retiré la parole jusqu'au ${dateHeure(moi.muet_jusqu)}.`, 403);
}
async function patienter(q, moi) {
	verifierParole(moi);
	await q.one('SELECT id FROM joueurs WHERE id = $1 FOR UPDATE', moi.id);
	if (await q.val('SELECT 1 FROM forum_messages WHERE joueur = $1 AND cree > now() - $2::int * interval \'1 second\' LIMIT 1', moi.id, settings.delaiForum)) throw new HttpError('Patientez quelques secondes entre deux messages.', 429);
}
const enCours = new Set();
// Un envoi à la fois par joueur, et par sujet à continuer
async function unSeul(cles, f) {
	if (cles.some(c => enCours.has(c))) throw new HttpError('Patientez quelques secondes entre deux messages.', 429);
	for (const c of cles) enCours.add(c);
	return f().finally(() => cles.forEach(c => enCours.delete(c)));
}
const ecrire = (q, id, moi, texte) => q.exec('INSERT INTO forum_messages (sujet, joueur, texte) VALUES ($1, $2, $3)', id, moi.id, lancer(texte));

async function monMessage(q, moi, id) {
	const m = await q.one(`SELECT m.*, s.ferme, (SELECT MIN(id) FROM forum_messages WHERE sujet = s.id) AS premier
		FROM forum_messages m JOIN forum_sujets s ON s.id = m.sujet WHERE m.id = $1 FOR UPDATE OF m`, numero(id));
	if (!m) throw new HttpError('Ce message n\'existe pas (ou plus).', 404);
	if (isAdmin(moi)) return m;
	if (m.joueur !== moi.id || m.ferme) throw new HttpError('Vous ne pouvez pas toucher à ce message.', 403);
	// Sinon on pourrait recommencer jusqu'au résultat voulu
	if (aTirage(m.texte)) throw new HttpError('Un message avec un tirage ne peut être ni modifié ni effacé.');
	return m;
}
const LA_BAS = 'Ce sujet se modère sur le forum d\'Eternaltwin.';
const basculer = colonne => async (moi, { id, oui }) => {
	if (!isAdmin(moi)) throw new HttpError('Réservé à la modération.', 403);
	const s = await db.one('SELECT etwin_id FROM forum_sujets WHERE id = $1', numero(id));
	if (relie(s) && (colonne !== 'epingle' || oui === true)) throw new HttpError(LA_BAS);
	await db.exec(`UPDATE forum_sujets SET ${colonne} = $2 WHERE id = $1`, id, oui === true);
	return { ok: true };
};

export const FORUM = {
	sujet(moi, d) {
		const titre = net(d.titre, TITRE_MAX), texte = net(d.texte, TEXTE_MAX, true);
		if (!titre || !texte) throw new HttpError('Il faut un titre et un message.');
		if (LINKED) return unSeul(['joueur ' + moi.id], async () => {
			await transaction(q => patienter(q, moi));
			return { id: await etNewThread(moi, titre, lancer(texte)) };
		});
		return transaction(async q => {
			await patienter(q, moi);
			const id = await q.val('INSERT INTO forum_sujets (titre, joueur) VALUES ($1, $2) RETURNING id', titre, moi.id);
			await ecrire(q, id, moi, texte);
			return { id };
		});
	},
	async repondre(moi, d) {
		const texte = net(d.texte, TEXTE_MAX, true), id = numero(d.id);
		if (!texte) throw new HttpError('Message vide.');
		const ouvrir = async q => {
			await patienter(q, moi);
			const s = await q.one('SELECT id, titre, ferme, etwin_id FROM forum_sujets WHERE id = $1 FOR UPDATE', id);
			if (!s) throw new HttpError('Ce sujet n\'existe pas (ou plus).', 404);
			if (s.ferme && (LINKED || !isAdmin(moi))) throw new HttpError('Sujet fermé.', 403);
			return s;
		};
		if (LINKED) await unSeul(['joueur ' + moi.id, 'sujet ' + id], async () => {
			const s = await transaction(ouvrir), t = lancer(texte);
			await (s.etwin_id ? etReply(moi, s, t) : etNewThread(moi, s.titre, t, id));
		});
		else await transaction(async q => {
			await ouvrir(q);
			await ecrire(q, id, moi, texte);
			await q.exec('UPDATE forum_sujets SET dernier = now() WHERE id = $1', id);
		});
		return { page: Math.ceil(await db.val('SELECT COUNT(*)::int FROM forum_messages WHERE sujet = $1', id) / PAR_SUJET) };
	},
	async modifier(moi, d) {
		verifierParole(moi);
		const titre = net(d.titre, TITRE_MAX), texte = net(d.texte, TEXTE_MAX, true);
		if (!texte) throw new HttpError('Message vide.');
		const partage = LINKED && await db.one('SELECT * FROM forum_messages WHERE id = $1 AND etwin_id IS NOT NULL', numero(d.id));
		if (partage) {
			if (partage.joueur !== moi.id) throw new HttpError('Vous ne pouvez pas toucher à ce message.', 403);
			if ([partage.texte, texte].some(aTirage) || texte.search(CODE) >= 0) throw new HttpError('Un message avec un tirage ne peut pas être modifié, et les tirages se font dans un nouveau message.');
			await unSeul(['joueur ' + moi.id], () => etEdit(moi, partage, texte));
			return { ok: true };
		}
		return transaction(async q => {
			const m = await monMessage(q, moi, d.id);
			if (!isAdmin(moi) && (aTirage(texte) || texte.search(CODE) >= 0)) throw new HttpError('Les tirages se font dans un nouveau message.');
			await q.exec('UPDATE forum_messages SET texte = $2, modifie = now() WHERE id = $1', m.id, lancer(texte, m.texte));
			if (titre && m.premier === m.id) await q.exec('UPDATE forum_sujets SET titre = $2 WHERE id = $1', m.sujet, titre);
			return { ok: true };
		});
	},
	effacer(moi, d) {
		return transaction(async q => {
			const m = await monMessage(q, moi, d.id);
			if (relie(m)) throw new HttpError(LA_BAS);
			await q.exec('DELETE FROM forum_messages WHERE id = $1', m.id);
			const le = await q.val('SELECT MAX(cree) FROM forum_messages WHERE sujet = $1', m.sujet);
			if (le) await q.exec('UPDATE forum_sujets SET dernier = $2 WHERE id = $1', m.sujet, le);
			else await q.exec('DELETE FROM forum_sujets WHERE id = $1', m.sujet);
			return { reste: !!le };
		});
	},
	epingler: basculer('epingle'),
	fermer: basculer('ferme'),
	async 'tout-lu'(moi) {
		await db.exec('UPDATE joueurs SET forum_lu = (SELECT COALESCE(MAX(id), 0) FROM forum_messages) WHERE id = $1', moi.id);
		return { ok: true };
	},
};
