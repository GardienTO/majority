// Règles pures, sans horloge ni réseau

// votes : { id: réponse ou null } de tous les joueurs en jeu
export function depouiller(votes, nbReponses = 3) {
	const comptes = Array(nbReponses).fill(0);
	for (const r of Object.values(votes)) if (r != null) comptes[r]++;
	const max = Math.max(...comptes);
	return { comptes, bonnes: max ? comptes.flatMap((n, i) => n === max ? [i] : []) : [] };
}

// Statistiques gagnées par un joueur sur une question ; salle : joueurs au départ
export function compteurs(reponse, { comptes, bonnes }, enJeu, salle) {
	if (reponse == null) return [];
	const total = comptes.reduce((a, b) => a + b), l = [];
	if (bonnes.includes(reponse)) {
		l.push('good');
		if (bonnes.length > 1) l.push('eq');
		if (total === enJeu && comptes[reponse] === total && total >= 10) l.push(total === salle ? 'unani3' : total >= 20 ? 'unani2' : 'unani1');
	} else {
		l.push('bad');
		const autres = total - 1;
		if (comptes[reponse] === 1 && autres >= 10 && comptes[bonnes[0]] === autres) l.push(autres === salle - 1 ? 'alone' : autres >= 20 ? 'twenty' : 'ten');
	}
	return l;
}

export const statRire = rieurs => rieurs === 1 ? 'mdr1' : rieurs < 5 ? 'mdr2' : 'mdr3';
export const RIRE_GENERAL = 5;

// Gagnants après une question, ou null si la partie continue. joueurs : { vies, avant, rep }
export function gagnants(joueurs, seuil) {
	const enVie = joueurs.filter(j => j.vies > 0);
	if (enVie.length > seuil) return null;
	// Tous éliminés d'un coup : ceux qui jouaient encore gagnent ensemble
	return enVie.length ? enVie : joueurs.filter(j => j.avant > 0 && j.rep != null);
}
