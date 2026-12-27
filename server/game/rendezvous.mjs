// Rendez-vous : un joueur propose une date, les autres s'inscrivent, et chacun la note dans son propre agenda
import { db, transaction } from '../core/db.mjs';
import { HttpError } from '../core/errors.mjs';
import { net, verifierParole } from './forum.mjs';
import { avatarUrl, isAdmin } from './players.mjs';
import { salleRdvOuverte } from './salles.mjs';

const MINUTE = 60000, JOUR = 24 * 60 * MINUTE;
const TEXTE_MAX = 100, LOIN = 60 * JOUR, DELAI = 10 * MINUTE;
const DUREE = 30 * MINUTE, RAPPEL = 15;
// Autres inscrits à partir desquels l'auteur ne peut plus annuler, seulement se désinscrire
const ATTENDU = 5;

const numero = v => {
	if (!Number.isInteger(v) || v < 1 || v > 2 ** 31 - 1) throw new HttpError('Ce rendez-vous n\'existe pas (ou plus).', 404);
	return v;
};
const INSCRITS = 'rendezvous_inscrits i JOIN joueurs j ON j.id = i.joueur AND NOT j.banni';
const INSCRIT = 'EXISTS (SELECT 1 FROM rendezvous_inscrits WHERE rendezvous = r.id AND joueur = $1)';
const enCours = r => r.etat === 'fixe' && new Date(r.debut) > new Date();

export async function pageRendezvous(moi) {
	// Annulé : montré jusqu'à l'heure prévue, à ceux qui comptaient venir
	const liste = await db.all(`SELECT r.id, r.texte, r.etat, r.debut, r.joueur, a.pseudo, ${INSCRIT} AS moi FROM rendezvous r LEFT JOIN joueurs a ON a.id = r.joueur
		WHERE r.etat = 'fixe' AND r.debut > now() - interval '1 hour' OR r.etat = 'annule' AND r.debut > now() AND ${INSCRIT} ORDER BY r.debut, r.id LIMIT 50`, moi?.id ?? 0);
	const inscrits = await db.all(`SELECT i.rendezvous, j.id, j.pseudo, j.avatar FROM ${INSCRITS} WHERE i.rendezvous = ANY($1::int[]) ORDER BY i.le, j.id`, liste.map(r => r.id));
	if (moi) await db.exec('UPDATE joueurs SET rdv_vu = now() WHERE id = $1', moi.id);
	return {
		propose: !!moi && (isAdmin(moi) || !liste.some(r => r.joueur === moi.id && enCours(r))),
		rendezvous: liste.map(r => {
			const l = inscrits.filter(i => i.rendezvous === r.id), amoi = !!moi && r.joueur === moi.id;
			const bloque = amoi && !isAdmin(moi) && enCours(r) && l.filter(i => i.id !== moi.id).length >= ATTENDU;
			return {
				...r, amoi, bloque, annulable: enCours(r) && !bloque && (amoi || isAdmin(moi)), ouvert: r.etat === 'fixe' && salleRdvOuverte(r), inscrits: l.length,
				joueurs: l.slice(0, 8).map(i => ({ id: i.id, pseudo: i.pseudo, img: avatarUrl(i.id, i.avatar) })),
			};
		}),
	};
}
// Pour l'addon : l'essentiel, sans toucher à la pastille des nouveautés
export async function resume(moi) {
	const l = await db.all(`SELECT r.id, r.texte, r.etat, r.debut, ${INSCRIT} AS moi, (SELECT COUNT(*)::int FROM ${INSCRITS} WHERE i.rendezvous = r.id) AS inscrits FROM rendezvous r
		WHERE r.etat = 'fixe' AND r.debut > now() - interval '1 minute' OR r.etat = 'annule' AND r.debut > now() AND ${INSCRIT} ORDER BY r.debut, r.id LIMIT 50`, moi?.id ?? 0);
	return { moi: moi?.pseudo ?? null, rendezvous: l.map(r => ({ ...r, ouvert: r.etat === 'fixe' && salleRdvOuverte(r) })) };
}
// Accueil : la salle ouverte, sinon le prochain rendez-vous
export async function prochain() {
	const l = await db.all(`SELECT r.id, r.debut, (SELECT COUNT(*)::int FROM ${INSCRITS} WHERE i.rendezvous = r.id) AS inscrits
		FROM rendezvous r WHERE etat = 'fixe' AND debut > now() - interval '1 hour' ORDER BY debut LIMIT 20`);
	const ouvert = l.find(r => salleRdvOuverte(r)), r = ouvert ?? l.find(x => new Date(x.debut) > new Date());
	return r ? { ...r, ouvert: !!ouvert } : null;
}
// Depuis sa dernière visite : rendez-vous proposés par d'autres, et annulations là où il était inscrit
export const nouvelles = moi => db.val(`SELECT COUNT(*)::int FROM rendezvous r WHERE debut > now() AND change > COALESCE($2::timestamptz, 'epoch')
	AND (etat = 'fixe' AND joueur IS DISTINCT FROM $1::int OR etat = 'annule' AND ${INSCRIT})`, moi.id, moi.rdv_vu);

export async function annuler(q, id) {
	const r = await q.one('SELECT * FROM rendezvous WHERE id = $1 FOR UPDATE', numero(id));
	if (!r || !enCours(r)) throw new HttpError('Ce rendez-vous n\'existe pas (ou plus).', 404);
	// Personne d'autre ne comptait venir : rien à annoncer
	if (await q.val('SELECT 1 FROM rendezvous_inscrits WHERE rendezvous = $1 AND joueur IS DISTINCT FROM $2 LIMIT 1', id, r.joueur)) await q.exec('UPDATE rendezvous SET etat = \'annule\', change = now() WHERE id = $1', id);
	else await q.exec('DELETE FROM rendezvous WHERE id = $1', id);
	return r;
}

export const RENDEZVOUS = {
	proposer(moi, d) {
		verifierParole(moi);
		if (!Number.isSafeInteger(d.date) || Math.abs(d.date) > 8e15) throw new HttpError('Choisissez une date.');
		const date = Math.floor(d.date / MINUTE) * MINUTE;
		if (date > Date.now() + LOIN) throw new HttpError('Pas plus de deux mois à l\'avance.');
		if (date < Date.now() + DELAI) throw new HttpError('Cette date est déjà passée, ou trop proche.');
		return transaction(async q => {
			await q.one('SELECT id FROM joueurs WHERE id = $1 FOR UPDATE', moi.id);
			if (!isAdmin(moi) && await q.val('SELECT 1 FROM rendezvous WHERE joueur = $1 AND etat = \'fixe\' AND debut > now() LIMIT 1', moi.id))
				throw new HttpError('Vous avez déjà proposé un rendez-vous : attendez qu\'il soit passé, ou annulez-le.');
			const id = await q.val('INSERT INTO rendezvous (joueur, texte, etat, debut) VALUES ($1, $2, \'fixe\', $3) RETURNING id', moi.id, net(d.texte, TEXTE_MAX), new Date(date));
			await q.exec('INSERT INTO rendezvous_inscrits (rendezvous, joueur) VALUES ($1, $2)', id, moi.id);
			return { id };
		});
	},
	venir: (moi, { id, oui }) => transaction(async q => {
		const r = await q.one('SELECT etat, debut FROM rendezvous WHERE id = $1 FOR UPDATE', numero(id));
		if (!r || r.etat !== 'fixe') throw new HttpError('Ce rendez-vous n\'existe pas (ou plus).', 404);
		if (!enCours(r)) throw new HttpError('Ce rendez-vous a déjà commencé.');
		if (oui === true) await q.exec('INSERT INTO rendezvous_inscrits (rendezvous, joueur) VALUES ($1, $2) ON CONFLICT DO NOTHING', id, moi.id);
		else await q.exec('DELETE FROM rendezvous_inscrits WHERE rendezvous = $1 AND joueur = $2', id, moi.id);
		return { ok: true };
	}),
	annuler: (moi, { id }) => transaction(async q => {
		// Verrouillé d'abord : personne ne s'inscrit entre le compte et l'annulation
		if (await q.val('SELECT joueur FROM rendezvous WHERE id = $1 FOR UPDATE', numero(id)) !== moi.id) throw new HttpError('Ce rendez-vous n\'est pas à vous.', 403);
		if (!isAdmin(moi) && await q.val(`SELECT COUNT(*)::int FROM ${INSCRITS} WHERE i.rendezvous = $1 AND i.joueur <> $2`, id, moi.id) >= ATTENDU)
			throw new HttpError('Trop de joueurs comptent venir pour annuler. Vous pouvez vous désinscrire : la partie aura lieu sans vous.', 403);
		await annuler(q, id);
		return { ok: true };
	}),
};

// ---- Fichier d'agenda (RFC 5545)

const utc = d => new Date(d).toISOString().replace(/[-:]|\.\d+/g, '');
const echapper = s => s.replace(/[\\;,]/g, c => '\\' + c).replace(/\n/g, '\\n');
// Lignes de 75 octets au plus, sans couper un caractère
function plier(l) {
	const r = [];
	let morceau = '';
	for (const c of l) {
		if (Buffer.byteLength(morceau + c) > 74) {
			r.push(morceau);
			morceau = '';
		}
		morceau += c;
	}
	return [...r, morceau].join('\r\n ');
}
export async function agenda(id, site) {
	const r = await db.one('SELECT id, texte, debut, change FROM rendezvous WHERE id = $1 AND etat = \'fixe\'', numero(id));
	if (!r) throw new HttpError('Ce rendez-vous n\'existe pas (ou plus).', 404);
	return [
		'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Majority//Rendez-vous//FR', 'BEGIN:VEVENT',
		`UID:majority-${r.id}@${new URL(site).hostname}`, 'DTSTAMP:' + utc(r.change), 'DTSTART:' + utc(r.debut), 'DTEND:' + utc(+new Date(r.debut) + DUREE),
		'SUMMARY:Partie de Majority', 'DESCRIPTION:' + echapper((r.texte ? r.texte + '\n' : '') + 'La salle ouvre 5 minutes avant : ' + site + 'rendez-vous'), 'URL:' + site + 'rendez-vous',
		'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Partie de Majority', `TRIGGER:-PT${RAPPEL}M`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', '',
	].map(plier).join('\r\n');
}
