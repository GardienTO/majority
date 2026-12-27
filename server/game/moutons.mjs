// Moutons : les robots qui complètent la salle. Ils votent comme la foule du bêtisier d'origine, et certains suivent les autres.
import { affinite } from './affinite.mjs';

const NOMS = ['Blanchette', 'Laineux', 'Bêêrnard', 'Toison', 'Flocon', 'Frisette', 'Pelote', 'Bouclette', 'Mérinos', 'Tondu', 'Brebiche', 'Bélier12',
	'Moumoute', 'Cachemire', 'Tricot', 'Mohair', 'Duvet', 'Cotonou', 'Nuage', 'Pâturin', 'Ovin74', 'Trèfle', 'Luzerne', 'Berlingot', 'Pompon', 'Chaussette',
	'Barbouille', 'Panurge', 'Rambouillet', 'Suffolk', 'Solognote', 'Mourérous', 'Texel', 'Lacaune', 'Shetland', 'Raïole', 'Bizet', 'Causse', 'Vendéen',
	'Charollais', 'Biquet', 'Agnelle', 'Gigotine', 'Belle-laine', 'Moufflon', 'Transhume', 'Bergerac', 'Pullover', 'Écharpe', 'Bonnet', 'Mitaine', 'Crochet',
	'Ruminou', 'Foinfoin', 'Clochette', 'Sautille', 'Dormeur', 'Saute-mouton', 'Mouton-noir', 'Garrigue', 'Alpage', 'Prairie', 'Enclos', 'Cabriole', 'Lainage'];

const hasard = (a, b) => a + Math.random() * (b - a);
function normale() {
	return Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
}

// Noms différents, dans le désordre, avec un numéro quand la liste est épuisée
export function noms(n) {
	const l = [...NOMS];
	for (let i = l.length - 1; i > 0; i--) {
		const k = Math.floor(Math.random() * (i + 1));
		[l[i], l[k]] = [l[k], l[i]];
	}
	return Array.from({ length: n }, (_, i) => l[i % l.length] + (i < l.length ? '' : '-' + (1 + Math.floor(i / l.length))));
}

const ATTRAIT = 2.6, IMPREVU = 0.55, SUIVEURS = 0.45;

// Chances de chaque réponse d'être choisie, communes à tout le troupeau pour une question
export function penchants({ question, sources, votes }) {
	// Les votes de l'époque, quand on les a
	if (votes) return votes.map(v => (v + 0.5) / (votes.reduce((a, b) => a + b) + 1.5));
	const e = sources.map(s => Math.exp(ATTRAIT * affinite(question, s, s.brute ?? s.reponse) + IMPREVU * normale()));
	const somme = e.reduce((a, b) => a + b);
	return e.map(v => v / somme);
}

// Moment du vote. Plus vif que les joueurs d'époque (la moitié avant 8 s, les derniers à la 29e) : personne n'attend un robot.
// seuls : il ne reste que des moutons en jeu, juste le temps de lire la question
export const delai = (question, seuls) => (seuls ? hasard(1.5, 4) : Math.min(10, 1.2 + 3.3 * Math.exp(0.6 * normale()))) / 30 * question;
// Tous les joueurs ont voté : les moutons en retard se dépêchent, mais on les voit encore voter les uns après les autres
export const delaiPresse = question => hasard(1, 4) / 30 * question;

// Chance qu'a chaque mouton de rire à cette question : une sur deux n'amuse personne
export const hilarite = () => Math.random() < 0.5 ? 0 : Math.min(0.35, -0.1 * Math.log(1 - Math.random()));
// On rit peu après avoir voté
export const delaiRire = question => hasard(0.5, 6) / 30 * question;

// comptes : votes déjà reçus
export function choisir(chances, comptes) {
	const total = comptes.reduce((a, b) => a + b);
	if (total && Math.random() < SUIVEURS) return comptes.indexOf(Math.max(...comptes));
	let x = Math.random();
	for (let i = 0; i < chances.length; i++) if ((x -= chances[i]) < 0) return i;
	return chances.length - 1;
}

// Quand un joueur rit, combien de moutons rient avec lui
export const contagion = () => Math.random() < 0.35 ? 0 : Math.floor(hasard(1, 7));
