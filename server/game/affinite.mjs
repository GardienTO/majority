// Quelle réponse la foule va-t-elle préférer ? Poids calés sur les votes de 265 vraies questions du bêtisier d'origine.

const simple = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const GENRES = [
	['nombre', /\b(combien|quel age|quelle annee|quel nombre|quel siecle|quand|quelle date)\b/],
	['personne', /\b(qui|quel (acteur|chanteur|president|joueur|homme|roi|peintre|ecrivain|realisateur|auteur|personnage|compositeur|humoriste|animateur|sportif|dieu|heros|pilote|philosophe)|quelle (actrice|chanteuse|femme|reine|deesse|heroine))\b/],
	['lieu', /\b(ou|quel(le)? (pays|ville|region|departement|continent|ile|etat|capitale|fleuve|mer|ocean)|la capitale)\b/],
	['animal', /\b(animal|oiseau|mammifere|poisson|insecte|reptile|chien)\b/],
	['oeuvre', /\b(groupe|chanson|album|film|serie|livre|roman|jeu video|emission)\b/],
];
export function genre(question) {
	const s = simple(question);
	return GENRES.find(([, r]) => r.test(s))?.[0] ?? 'chose';
}

// question et source (la question d'où vient la réponse) : { genre, etiquettes }
export function affinite(question, source, reponse) {
	const communes = source.etiquettes.filter(e => question.etiquettes.includes(e)).length;
	let a = 0;
	if (communes) a += 0.15;
	if (communes > 1) a += 0.31;
	if (source.genre === question.genre) a += question.genre === 'chose' ? 0.16 : 0.67;
	if (question.genre === 'personne' && /^\p{Lu}\S+ (\S+ )?\p{Lu}/u.test(reponse)) a += 0.34;
	if (question.genre !== 'nombre' && /^\d+$/.test(reponse)) a -= 0.3;
	if (/^(une?|les|des) /i.test(reponse)) a += 0.13;
	return a;
}
