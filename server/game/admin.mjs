// Administration : tableau de bord, joueurs, parties, modération, réglages et journal.
// Tout ce qui change quelque chose est noté dans le journal, dans la même transaction.
import { ETERNALTWIN, adminFromEnv } from '../config.mjs';
import { db, transaction } from '../core/db.mjs';
import { HttpError } from '../core/errors.mjs';
import { LINKED } from './etforum.mjs';
import { FORUM } from './forum.mjs';
import { avatarUrl, setAvatar, isAdmin } from './players.mjs';
import { annuler } from './rendezvous.mjs';
import { NOMS, applySettings, writeSettings, allSettings } from './settings.mjs';
import { annulerPartie, dansUnePartie, expulser, sallesOuvertes } from './salles.mjs';

const PAR_PAGE = 30, JOURS = 30, FUSEAU = 'Europe/Paris';
const EN_LIGNE = 'visite > now() - interval \'5 minutes\'';

const noter = (q, moi, action, cible = null) => q.exec('INSERT INTO journal_admin (admin, action, cible, nom_cible) VALUES ($1, $2, $3, $4)', moi.pseudo, action, cible?.id ?? null, cible?.pseudo ?? null);
const entre = (v, min, max, quoi) => {
	if (!Number.isInteger(v) || v < min || v > max) throw new HttpError(`${quoi} : un nombre de ${min} à ${max}.`);
	return v;
};
const extrait = t => t.replace(/\s+/g, ' ').slice(0, 120);
// Une page de liste : compte, puis lignes
async function paginer(p, compte, lignes) {
	const page = p >= 1 && p <= 1e6 ? p : 1, total = await compte();
	return { total, page, pages: Math.max(1, Math.ceil(total / PAR_PAGE)), ...await lignes((page - 1) * PAR_PAGE) };
}

async function parJour(table, colonne, quoi = '*', filtre = '') {
	const m = new Map((await db.all(`SELECT to_char(${colonne} AT TIME ZONE $1, 'YYYY-MM-DD') AS jour, COUNT(${quoi})::int AS n
		FROM ${table} WHERE ${colonne} > now() - interval '${JOURS + 1} days' ${filtre} GROUP BY 1`, FUSEAU)).map(r => [r.jour, r.n]));
	const fin = new Date(new Intl.DateTimeFormat('en-CA', { timeZone: FUSEAU }).format() + 'T12:00:00Z');
	return Array.from({ length: JOURS }, (_, i) => new Date(fin - (JOURS - 1 - i) * 86400000).toISOString().slice(0, 10)).map(j => [j, m.get(j) ?? 0]);
}

async function tableau() {
	return {
		...await db.one(`SELECT COUNT(*)::int AS joueurs, COUNT(*) FILTER (WHERE ${EN_LIGNE})::int AS enligne, COUNT(*) FILTER (WHERE visite > now() - interval '1 day')::int AS vus1,
			COUNT(*) FILTER (WHERE visite > now() - interval '7 days')::int AS vus7, COUNT(*) FILTER (WHERE banni)::int AS bannis FROM joueurs`),
		...await db.one(`SELECT COUNT(*) FILTER (WHERE etat = 'finie')::int AS finies, COUNT(*) FILTER (WHERE etat = 'annulee')::int AS annulees,
			COUNT(*) FILTER (WHERE etat = 'finie' AND fin > now() - interval '1 day')::int AS finies1, COALESCE(SUM(questions) FILTER (WHERE etat = 'finie'), 0)::int AS posees FROM parties`),
		...await db.one(`SELECT (SELECT COUNT(*)::int FROM forum_messages) AS messages, (SELECT COUNT(*)::int FROM forum_sujets) AS sujets,
			(SELECT COUNT(*)::int FROM betisier) AS betisier, (SELECT COUNT(*)::int FROM betisier WHERE NOT archive) AS betisier_neuf, (SELECT COUNT(*)::int FROM questions WHERE active) AS questions,
			pg_database_size(current_database())::bigint AS base`),
		salles: sallesOuvertes(),
		courbes: {
			parties: await parJour('parties', 'debut', '*', 'AND etat <> \'annulee\''), actifs: await parJour('parties JOIN participations ON partie = parties.id', 'debut', 'DISTINCT joueur'),
			inscriptions: await parJour('joueurs', 'cree'), messages: await parJour('forum_messages', 'cree'),
		},
		serveur: { node: process.version, depuis: Math.round(process.uptime()), memoire: process.memoryUsage().rss },
	};
}

const FILTRES = {
	enligne: EN_LIGNE, actifs: 'visite > now() - interval \'7 days\'', inactifs: '(visite IS NULL OR visite < now() - interval \'30 days\')',
	muets: 'muet_jusqu > now()', bannis: 'banni', admins: 'admin',
};
const TRIS = { visite: 'visite DESC NULLS LAST', cree: 'id DESC', victoires: 'victoires DESC', parties: 'parties DESC', pseudo: 'LOWER(pseudo)' };
const ligneJoueur = j => ({
	id: j.id, pseudo: j.pseudo, victoires: j.victoires, parties: j.parties, cree: j.cree, visite: j.visite, enligne: !!j.visite && Date.now() - new Date(j.visite) < 300000,
	banni: j.banni, admin: isAdmin(j), muet_jusqu: j.muet_jusqu && new Date(j.muet_jusqu) > new Date() ? j.muet_jusqu : null,
});
function joueurs({ q, filtre, tri, p }) {
	const cherche = String(q ?? '').trim().slice(0, 20);
	const ou = 'strpos(LOWER(pseudo), LOWER($1)) > 0' + (Object.hasOwn(FILTRES, filtre ?? '') ? ' AND ' + FILTRES[filtre] : '');
	const ordre = Object.hasOwn(TRIS, tri ?? '') ? TRIS[tri] : TRIS.visite;
	return paginer(p, () => db.val(`SELECT COUNT(*)::int FROM joueurs WHERE ${ou}`, cherche),
		async debut => ({ joueurs: (await db.all(`SELECT * FROM joueurs WHERE ${ou} ORDER BY ${ordre}, id LIMIT ${PAR_PAGE} OFFSET $2`, cherche, debut)).map(ligneJoueur) }));
}

async function joueur({ id }) {
	const j = Number.isInteger(id) && await db.one('SELECT * FROM joueurs WHERE id = $1', id);
	if (!j) throw new HttpError('Ce joueur n\'existe pas.', 404);
	const etwin = j.etwin_id && ETERNALTWIN;
	return {
		...ligneJoueur(j), avatar: avatarUrl(j.id, j.avatar), perso: j.avatar > 0, etwin: etwin ? `${etwin.uri}users/${j.etwin_id}` : null, enPartie: dansUnePartie(id),
		messages: await db.val('SELECT COUNT(*)::int FROM forum_messages WHERE joueur = $1', id),
		dernieres: await db.all('SELECT p.id, p.debut, p.etat, p.questions, x.victoire FROM participations x JOIN parties p ON p.id = x.partie WHERE x.joueur = $1 ORDER BY p.id DESC LIMIT 10', id),
		journal: await db.all('SELECT admin, action, le FROM journal_admin WHERE cible = $1 ORDER BY id DESC LIMIT 10', id),
	};
}

async function parties({ filtre, p }) {
	const ou = { finies: 'etat = \'finie\'', annulees: 'etat = \'annulee\'' }[filtre] ?? 'TRUE';
	return {
		salles: sallesOuvertes(),
		...await paginer(p, () => db.val(`SELECT COUNT(*)::int FROM parties WHERE ${ou}`), async debut => ({
			parties: await db.all(`SELECT p.id, p.debut, p.fin, p.etat, p.questions, p.humains,
				(SELECT COALESCE(json_agg(json_build_object('id', j.id, 'pseudo', j.pseudo, 'victoire', x.victoire) ORDER BY x.victoire DESC, j.id), '[]') FROM participations x JOIN joueurs j ON j.id = x.joueur WHERE x.partie = p.id) AS joueurs
				FROM parties p WHERE ${ou} ORDER BY p.id DESC LIMIT ${PAR_PAGE} OFFSET $1`, debut),
		})),
	};
}

const moderation = ({ p }) => paginer(p, () => db.val('SELECT COUNT(*)::int FROM forum_messages'), async debut => ({
	messages: await db.all(`SELECT m.id, m.sujet, m.texte, m.cree, m.joueur, COALESCE(j.pseudo, m.auteur, 'Modération') AS pseudo, s.titre, ${LINKED} AND m.etwin_id IS NOT NULL AS relie FROM forum_messages m LEFT JOIN joueurs j ON j.id = m.joueur
		JOIN forum_sujets s ON s.id = m.sujet ORDER BY m.id DESC LIMIT ${PAR_PAGE} OFFSET $1`, debut),
	punis: await db.all('SELECT id, pseudo, banni, muet_jusqu FROM joueurs WHERE banni OR muet_jusqu > now() ORDER BY LOWER(pseudo) LIMIT 100'),
}));
const betisier = ({ p }) => paginer(p, () => db.val('SELECT COUNT(*)::int FROM betisier WHERE NOT archive'), async debut => ({
	questions: await db.all(`SELECT id, question, reponses, votes, rires, le FROM betisier WHERE NOT archive ORDER BY id DESC LIMIT ${PAR_PAGE} OFFSET $1`, debut),
}));
const rendezvous = ({ p }) => paginer(p, () => db.val('SELECT COUNT(*)::int FROM rendezvous'), async debut => ({
	rendezvous: await db.all(`SELECT r.id, r.texte, r.etat, r.debut, r.joueur, COALESCE(j.pseudo, 'compte supprimé') AS pseudo, (SELECT COUNT(*)::int FROM rendezvous_inscrits WHERE rendezvous = r.id) AS inscrits
		FROM rendezvous r LEFT JOIN joueurs j ON j.id = r.joueur ORDER BY r.debut DESC, r.id DESC LIMIT ${PAR_PAGE} OFFSET $1`, debut),
}));
const journal = ({ p }) => paginer(p, () => db.val('SELECT COUNT(*)::int FROM journal_admin'), async debut => ({
	lignes: await db.all(`SELECT admin, action, cible, nom_cible, le FROM journal_admin ORDER BY id DESC LIMIT ${PAR_PAGE} OFFSET $1`, debut),
}));

export const VUES = { tableau, joueurs, joueur, parties, moderation, betisier, rendezvous, journal, reglages: allSettings };

// Actions sur un joueur : (q, joueur, demande, moi) -> phrase du journal

const pasMoi = (j, moi) => {
	if (j.id === moi.id) throw new HttpError('Impossible sur votre propre compte.');
	if (isAdmin(j)) throw new HttpError('Ce joueur est administrateur : retirez-lui d\'abord ce rôle.');
};
const SUR_JOUEUR = {
	async points(q, j, { n }) {
		if (dansUnePartie(j.id)) throw new HttpError('Ce joueur est en pleine partie : attendez la fin.');
		entre(n, 0, j.parties, 'Points (pas plus que de parties jouées)');
		await q.exec('UPDATE joueurs SET victoires = $2 WHERE id = $1', j.id, n);
		await q.exec('INSERT INTO stats (joueur, stat, nombre) VALUES ($1, \'wins\', $2) ON CONFLICT (joueur, stat) DO UPDATE SET nombre = $2', j.id, n);
		return `a changé les points : ${j.victoires} → ${n}`;
	},
	async pseudo(q, j, { pseudo }) {
		const p = String(pseudo ?? '').normalize('NFC').trim();
		if (!/^[\p{L}\p{N}_ -]{2,20}$/u.test(p)) throw new HttpError('Pseudo : de 2 à 20 lettres ou chiffres.');
		if (await q.val('SELECT 1 FROM joueurs WHERE LOWER(pseudo) = LOWER($1) AND id <> $2', p, j.id)) throw new HttpError('Ce pseudo est déjà pris.');
		await q.exec('UPDATE joueurs SET pseudo = $2 WHERE id = $1', j.id, p);
		return `a changé le pseudo en « ${p} »`;
	},
	async parole(q, j, { heures }, moi) {
		entre(heures, 0, 8760, 'Heures');
		if (heures) pasMoi(j, moi);
		await q.exec('UPDATE joueurs SET muet_jusqu = CASE WHEN $2::int > 0 THEN now() + $2::int * interval \'1 hour\' END WHERE id = $1', j.id, heures);
		return heures ? `a retiré la parole pour ${heures} h` : 'a rendu la parole';
	},
	async bannir(q, j, { oui }, moi) {
		pasMoi(j, moi);
		await q.exec('UPDATE joueurs SET banni = $2 WHERE id = $1', j.id, oui === true);
		if (oui === true) await q.exec('DELETE FROM sessions WHERE joueur = $1', j.id);
		return oui === true ? 'a banni ce joueur' : 'a levé le bannissement';
	},
	async admin(q, j, { oui }, moi) {
		if (j.id === moi.id) throw new HttpError('Vous ne pouvez pas changer votre propre rôle.');
		if (oui !== true && adminFromEnv(j)) throw new HttpError('Ce joueur est nommé dans MAJORITY_ADMINS, sur le serveur.');
		if (j.banni) throw new HttpError('Ce joueur est banni.');
		await q.exec('UPDATE joueurs SET admin = $2 WHERE id = $1', j.id, oui === true);
		return oui === true ? 'a nommé administrateur' : 'a retiré le rôle d\'administrateur';
	},
	async supprimer(q, j, d, moi) {
		pasMoi(j, moi);
		if (d.pseudo !== j.pseudo) throw new HttpError('Le pseudo recopié ne correspond pas.');
		if (dansUnePartie(j.id)) throw new HttpError('Ce joueur est en pleine partie : attendez la fin.');
		await q.exec('DELETE FROM joueurs WHERE id = $1', j.id);
		await q.exec('DELETE FROM forum_sujets s WHERE NOT EXISTS (SELECT 1 FROM forum_messages WHERE sujet = s.id)');
		await q.exec('UPDATE forum_sujets s SET dernier = (SELECT MAX(cree) FROM forum_messages WHERE sujet = s.id)');
		return 'a supprimé le compte';
	},
};

export const ADMIN = {
	async joueur(moi, d) {
		const id = entre(d.id, 1, 2 ** 31 - 1, 'Joueur');
		if (d.action === 'avatar') {
			const j = await db.one('SELECT id, pseudo FROM joueurs WHERE id = $1', id);
			if (!j) throw new HttpError('Ce joueur n\'existe pas.', 404);
			await setAvatar(id, null);
			await noter(db, moi, 'a retiré l\'avatar', j);
			return { ok: true };
		}
		if (!Object.hasOwn(SUR_JOUEUR, d.action ?? '')) throw new HttpError('Action inconnue.');
		await transaction(async q => {
			const j = await q.one('SELECT * FROM joueurs WHERE id = $1 FOR UPDATE', id);
			if (!j) throw new HttpError('Ce joueur n\'existe pas.', 404);
			const phrase = await SUR_JOUEUR[d.action](q, j, d, moi);
			await noter(q, moi, phrase, d.action === 'supprimer' ? { pseudo: j.pseudo } : j);
		});
		if (d.action === 'bannir' && d.oui === true) expulser(id);
		return { ok: true };
	},
	async partie(moi, { salle }) {
		if (!await annulerPartie(salle)) throw new HttpError('Cette partie est déjà finie.');
		await noter(db, moi, 'a annulé une partie en cours');
		return { ok: true };
	},
	async message(moi, { id }) {
		const m = Number.isInteger(id) && await db.one('SELECT m.texte, j.id, j.pseudo FROM forum_messages m LEFT JOIN joueurs j ON j.id = m.joueur WHERE m.id = $1', id);
		if (!m) throw new HttpError('Ce message n\'existe plus.', 404);
		await FORUM.effacer(moi, { id });
		await noter(db, moi, `a effacé un message du forum : « ${extrait(m.texte)} »`, m);
		return { ok: true };
	},
	async question(moi, { id }) {
		const q = Number.isInteger(id) && await db.val('DELETE FROM betisier WHERE id = $1 AND NOT archive RETURNING question', id);
		if (!q) throw new HttpError('Cette question n\'est plus dans le bêtisier.', 404);
		await noter(db, moi, `a retiré du bêtisier : « ${extrait(q)} »`);
		return { ok: true };
	},
	async rendezvous(moi, { id }) {
		await transaction(async q => {
			const r = await annuler(q, id);
			await noter(q, moi, `a annulé un rendez-vous${r.texte ? ` : « ${extrait(r.texte)} »` : ''}`, r.joueur && await q.one('SELECT id, pseudo FROM joueurs WHERE id = $1', r.joueur));
		});
		return { ok: true };
	},
	async reglages(moi, d) {
		applySettings(await transaction(async q => {
			const change = await writeSettings(q, d);
			for (const [k, v] of Object.entries(change)) await noter(q, moi, `a réglé « ${NOMS[k]} » : ${v === true ? 'oui' : v === false ? 'non' : v === '' ? 'vide' : v}`);
			return change;
		}));
		return allSettings();
	},
};
