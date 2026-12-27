// Quand prévenir, et de quoi. Sans rien du navigateur : testé par tests/addon.test.mjs
export const OUVERTURE = 5;   // minutes : la salle ouvre avant l'heure
const MINUTE = 60000;

// rendezvous : réponse du site ; avance : rappel en plus, en minutes, 0 pour aucun ; dits : clés déjà annoncées.
// Une date passée est à annoncer tout de suite : ordinateur en veille, ou inscription tardive
export function aPrevoir(rendezvous, avance, dits, maintenant) {
	const l = [];
	for (const r of rendezvous) {
		if (!r.moi) continue;
		const debut = +new Date(r.debut), salle = debut - OUVERTURE * MINUTE;
		if (r.etat === 'annule') l.push({ cle: 'annule:' + r.id, quand: maintenant, fin: debut, r });
		else {
			// Trop tard une minute après l'heure : la partie est lancée
			l.push({ cle: 'salle:' + r.id, quand: salle, fin: debut + MINUTE, r });
			if (avance > OUVERTURE) l.push({ cle: 'rappel:' + r.id, quand: debut - avance * MINUTE, fin: salle, r });
		}
	}
	return l.filter(x => maintenant < x.fin && !(x.cle in dits)).sort((a, b) => a.quand - b.quand);
}
// Oublie les annonces de plus de trois mois
export const trier = (dits, maintenant) => Object.fromEntries(Object.entries(dits).filter(([, t]) => maintenant - t < 90 * 24 * 60 * MINUTE));
