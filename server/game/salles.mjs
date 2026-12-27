// Où est chaque joueur : la salle d'attente ouverte et les parties en cours
import { MSG } from '../../src/js/common/Protocole.js';
import { db } from '../core/db.mjs';
import { HttpError } from '../core/errors.mjs';
import { Partie } from './partie.mjs';

let ouverte = null;
const parties = new Set();

function creer(liberer, rdv) {
	const p = new Partie(x => {
		parties.delete(x);
		liberer(x);
	}, liberer, rdv);
	parties.add(p);
	return p;
}
const ordinaire = () => ouverte ??= creer(p => {
	if (ouverte === p) ouverte = null;
});

// ---- Rendez-vous : une salle à part, ouverte un peu avant l'heure dite. Pleine, elle attend l'heure et une autre s'ouvre

const RDV_AVANT = 5 * 60000, RDV_APRES = 60000;
const sallesRdv = new Map(), rdvLances = new Set();
export function salleRdvOuverte({ id, debut }) {
	const reste = new Date(debut) - Date.now();
	return sallesRdv.has(id) || reste <= RDV_AVANT && (reste > 0 || reste > -RDV_APRES && !rdvLances.has(id));
}
function salleRdv({ id, debut }) {
	if (!sallesRdv.has(id)) sallesRdv.set(id, creer(p => {
		if (p.etat === 'depart') rdvLances.add(id);
		if (sallesRdv.get(id) === p) sallesRdv.delete(id);
	}, Math.max(0, new Date(debut) - Date.now())));
	const p = sallesRdv.get(id);
	p.rdvId = id;
	return p;
}
// Le rendez-vous demandé, sinon celui où le joueur est inscrit, si sa salle est ouverte
async function rdvOuvert(joueur, demande) {
	const l = await db.all(`SELECT id, debut FROM rendezvous r WHERE etat = 'fixe' AND debut BETWEEN now() - interval '1 hour' AND now() + interval '5 minutes' AND ${demande === undefined
		? 'EXISTS (SELECT 1 FROM rendezvous_inscrits WHERE rendezvous = r.id AND joueur = $1)' : 'id = $1'} ORDER BY debut`, demande ?? joueur);
	return l.find(salleRdvOuverte) ?? null;
}

export function placeDe(id) {
	for (const p of parties) {
		const j = p.joueurs.get(id);
		if (j && !j.parti) return { p, j };
	}
	return null;
}

const RATEE = 'parties.id = partie AND joueur = $1 AND NOT vue AND etat <> \'cours\'';
// Le joueur a-t-il une partie à retrouver, ou à apprendre finie ?
export const attendu = async id => !!placeDe(id) || !!await db.val(`SELECT 1 FROM participations, parties WHERE ${RATEE} LIMIT 1`, id);

// « Je joue ! » : une place dans la salle ouverte, sauf si le joueur en a déjà une ; ou « Entrer dans la salle » d'un rendez-vous
export async function inscrire(joueur, demande) {
	const rdv = await rdvOuvert(joueur.id, demande);
	if (demande !== undefined && !rdv) throw new HttpError('La salle de ce rendez-vous n\'est pas ouverte.');
	await db.exec(`UPDATE participations SET vue = TRUE FROM parties WHERE ${RATEE}`, joueur.id);
	const place = placeDe(joueur.id);
	// Encore dans une autre salle d'attente : il la quitte pour son rendez-vous
	if (place && demande !== undefined && place.p.etat === 'attente' && place.p.rdvId !== rdv.id) {
		const lignes = [...place.j.lignes];
		place.j.lignes.clear();
		place.p.partir(place.j);
		lignes.forEach(ws => ws.close(1000));
	}
	return placeDe(joueur.id) ?? entrer(joueur, rdv);
}
function entrer(joueur, rdv) {
	const p = rdv ? salleRdv(rdv) : ordinaire();
	p.entrer(joueur);
	const j = p.joueurs.get(joueur.id);
	// Libérée si la page de jeu ne s'ouvre pas
	p.surveiller(j);
	return { p, j };
}

// ---- Administration

const ETATS = { attente: 'en attente', depart: 'départ', question: 'question', resultat: 'résultat', finie: 'finie' };
export const sallesOuvertes = () => [...parties].map(p => ({
	salle: p.creee, rdv: p.rdv !== null, etat: ETATS[p.etat], question: p.numero, places: p.joueurs.size, enJeu: p.enJeu.length, humains: p.humains.map(j => ({ id: j.id, pseudo: j.nom, vies: j.vies, present: j.lignes.size > 0 })),
}));
export const dansUnePartie = id => [...parties].some(p => p.joueurs.has(id));
export async function annulerPartie(salle) {
	const p = [...parties].find(x => x.creee === salle);
	await p?.annuler();
	return !!p;
}
// Joueur banni : ses pages de jeu se ferment, sa place se libère si la partie n'a pas commencé
export function expulser(id) {
	for (const p of parties) {
		const j = p.joueurs.get(id);
		if (!j) continue;
		const lignes = [...j.lignes];
		j.lignes.clear();
		lignes.forEach(ws => ws.close(1008));
		if (p.etat === 'attente') p.partir(j);
		else j.parti = true;
	}
}

export async function accueillir(ws, joueur) {
	let place = placeDe(joueur.id);
	if (!place) {
		// Une partie terminée ou annulée sans lui : il l'apprend avant d'en commencer une autre
		const ratee = await db.one(`UPDATE participations SET vue = TRUE FROM parties WHERE ${RATEE} RETURNING partie, etat`, joueur.id);
		if (ws.readyState !== ws.OPEN) return;
		if (ratee) {
			ws.send(JSON.stringify([MSG.INTERROMPUE, ratee.etat === 'annulee']));
			return ws.close(1000);
		}
		const rdv = await rdvOuvert(joueur.id);
		if (ws.readyState !== ws.OPEN) return;
		place = placeDe(joueur.id) ?? entrer(joueur, rdv);
	}
	const { p, j } = place;
	p.brancher(j, ws);
	ws.on('message', brut => {
		if (!j.lignes.has(ws)) return;
		try {
			const m = JSON.parse(brut);
			if (Array.isArray(m)) p.recevoir(j, ws, m);
		} catch (e) {
			if (!(e instanceof SyntaxError)) console.error('Majority : message :', e);
		}
	});
	ws.on('close', () => p.debrancher(j, ws));
}

// Parties coupées par l'arrêt du serveur précédent
export const reprendre = () => db.exec('UPDATE parties SET etat = \'annulee\', fin = now() WHERE etat = \'cours\'');
export async function fermerSalles() {
	await Promise.all([...parties].map(p => p.annuler().catch(e => console.error('Majority : arrêt :', e.message))));
}
export const joueursEnLigne = () => [...parties].reduce((n, p) => n + p.humains.filter(j => j.lignes.size).length, 0);
