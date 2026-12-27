// Comment l'original choisissait ses réponses, retrouvé sur 493 tirages d'époque (303 filmés, 190 du bêtisier) :
// surtout des réponses à des questions de même tournure, sans égard au thème ni à la difficulté, et une fois sur six n'importe lesquelles.

const simple = s => s.toLowerCase().replaceAll('œ', 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const PERSONNES = new Set(('acteur actrice chanteur chanteuse president joueur joueuse homme femme roi reine peintre ecrivain realisateur auteur personnage compositeur humoriste '
	+ 'animateur animatrice sportif dieu deesse heros heroine pilote philosophe comedien comedienne empereur pape artiste musicien rappeur dessinateur explorateur scientifique savant '
	+ 'tennisman footballeur boxeur navigateur poete dramaturge sculpteur couturier createur inventeur general ministre politicien candidat candidate journaliste celebre mannequin').split(' '));
const LIEUX = new Set('pays ville region departement continent ile etat capitale fleuve mer ocean'.split(' '));

export const FORMES = ['quel', 'personne', 'quelle', 'comment', 'lieu', 'que', 'couleur', 'autre'];
export function forme(question) {
	const s = simple(question), mots = s.split(' ');
	const i = mots.findIndex(m => /^(quel(le)?s?|comment|qui)$/.test(m)), suivant = mots[i + 1];
	if (i >= 0 && (mots[i] === 'qui' || PERSONNES.has(suivant))) return 'personne';
	if (i >= 0 && LIEUX.has(suivant) || mots[0] === 'ou') return 'lieu';
	if (/couleur/.test(s)) return 'couleur';
	if (/\b(ou\b(?! (est ce )?(un|une|le|la|les|des)\b)|quelles\b|quels\b)/.test(s)) return 'autre';
	return /\bquelle\b/.test(s) ? 'quelle' : /\bquel\b/.test(s) ? 'quel' : /\bcomment\b/.test(s) ? 'comment' : /\b(que|qu)\b/.test(s) ? 'que' : 'autre';
}

const AU_HASARD = 0.16;
// Pour chaque forme de question, d'où viennent les réponses (en %, dans l'ordre de FORMES)
const ORIGINES = {
	quel: [57, 23, 2, 0, 7, 10, 0, 1],
	personne: [31, 61, 3, 1, 2, 1, 0, 1],
	quelle: [1, 5, 71, 0, 21, 0, 1, 1],
	comment: [9, 5, 1, 75, 1, 4, 0, 5],
	lieu: [3, 2, 17, 0, 75, 0, 0, 3],
	que: [50, 15, 2, 17, 6, 6, 2, 2],
	couleur: [6, 5, 14, 2, 8, 1, 62, 2],
	autre: [32, 13, 17, 8, 9, 8, 0, 13],
};
// Trois formes de question où prendre les réponses ; null : n'importe laquelle
export function origines(f) {
	if (Math.random() < AU_HASARD) return [null, null, null];
	const poids = ORIGINES[f], total = poids.reduce((a, b) => a + b);
	return [0, 0, 0].map(() => {
		let x = Math.random() * total;
		return FORMES[poids.findIndex(p => (x -= p) < 0)] ?? null;
	});
}

// L'original ne mettait en majuscule que les lettres sans accent
export const majuscule = s => s.replace(/^[a-z]/, c => c.toUpperCase());
