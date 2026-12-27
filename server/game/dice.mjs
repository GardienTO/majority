// Jeux de rôle du forum : le tirage est fait ici et écrit dans le message
import { randomInt } from 'node:crypto';
import { CODE, TIRAGE } from '../../src/js/common/dice.js';

const un = l => l[randomInt(l.length)];
const VALEURS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 'Valet', 'Dame', 'Roi', 'As'], COULEURS = ['Trèfle', 'Pique', 'Cœur', 'Carreau'];
const LANCER = {
	lettre: () => un('ABCDEFGHIJKLMNOPQRSTUVWXYZ'),
	consonne: () => un('BCDFGHJKLMNPQRSTVWXZ'),
	voyelle: () => un('AEIOUY'),
	pfc: () => un(['Pierre', 'Papier', 'Ciseaux']),
	pf: () => un(['Pile', 'Face']),
	carte: () => `${un(VALEURS)} de ${un(COULEURS)}`,
};

// Un résultat tapé à la main est tiré à nouveau ; seuls restent ceux du message d'avant
export function lancer(texte, avant = '') {
	const gardes = avant.match(TIRAGE) ?? [];
	const relancer = (m, code) => {
		const i = gardes.indexOf(m), nom = code.toLowerCase();
		if (i >= 0) return gardes.splice(i, 1)[0];
		return `{${nom}=${LANCER[nom]?.() ?? 1 + randomInt(Number(nom.slice(1)))}}`;
	};
	return texte.replace(TIRAGE, relancer).replace(CODE, relancer);
}
// Message écrit ailleurs : un tirage n'y vaut rien, il reste un simple texte
export const recopier = texte => texte.replace(TIRAGE, '[$1 : $2]');
