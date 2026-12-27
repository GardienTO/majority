// Réglages modifiables dans l'administration : gardés en base, tenus en mémoire
import { RULES } from '../config.mjs';
import { db } from '../core/db.mjs';
import { HttpError } from '../core/errors.mjs';

// Règles du jeu : [nom, minimum, maximum, unité en ms]. Elles comptent dès la prochaine salle d'attente
const JEU = {
	joueurs: ['joueurs pour lancer une partie', 3, 200, 1],
	joueursMax: ['joueurs au plus dans une partie', 3, 200, 1],
	joueursRdv: ['joueurs au plus dans un rendez-vous', 3, 200, 1],
	attente: ['attente avant les moutons', 1, 3600, 1000],
	question: ['temps pour répondre', 5, 300, 1000],
};
export const NOMS = {
	...Object.fromEntries(Object.entries(JEU).map(([k, v]) => [k, v[0]])),
	moutons: 'moutons dans les parties', delaiForum: 'attente entre deux messages', annonce: 'annonce', ferme: 'site fermé', raison: 'message de fermeture',
};
export const settings = { delaiForum: 10, annonce: '', ferme: false, raison: '' };
export const FERMETURE = 'Majority est fermé pour travaux. Revenez un peu plus tard !';

const lire = k => k in JEU ? RULES[k] / JEU[k][3] : k === 'moutons' ? RULES.moutons : settings[k];
function poser(k, v) {
	if (k in JEU) RULES[k] = v * JEU[k][3];
	else if (k === 'moutons') RULES.moutons = v;
	else settings[k] = v;
}
export const allSettings = () => Object.fromEntries(Object.keys(NOMS).map(k => [k, lire(k)]));

export async function loadSettings() {
	for (const { cle, valeur } of await db.all('SELECT cle, valeur FROM reglages')) if (Object.hasOwn(NOMS, cle)) poser(cle, JSON.parse(valeur));
}

function verifier(k, v) {
	if (!Object.hasOwn(NOMS, k)) throw new HttpError('Réglage inconnu.');
	if (k === 'annonce' || k === 'raison') return String(v ?? '').replace(/[\p{C}\p{Zl}\p{Zp}]+/gu, ' ').trim().slice(0, 300);
	if (k === 'moutons' || k === 'ferme') return v === true;
	const [min, max] = JEU[k]?.slice(1, 3) ?? [0, 3600];
	if (!Number.isInteger(v) || v < min || v > max) throw new HttpError(`Nombre attendu pour « ${NOMS[k]} » : de ${min} à ${max}.`);
	return v;
}
// Vérifie tout, puis écrit ce qui change vraiment ; applySettings() une fois la transaction finie
export async function writeSettings(q, d) {
	const change = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, verifier(k, v)]).filter(([k, v]) => v !== lire(k)));
	for (const [k, v] of Object.entries(change)) await q.exec('INSERT INTO reglages (cle, valeur) VALUES ($1, $2) ON CONFLICT (cle) DO UPDATE SET valeur = $2', k, JSON.stringify(v));
	return change;
}
export const applySettings = change => Object.entries(change).forEach(([k, v]) => poser(k, v));
