// Statistiques, trophées et titres d'origine. icones : [seuil, image] ; titres : [seuil, texte, avant le pseudo]
export const OBJECTIFS = [
	{ id: 'plays', nom: 'Parties Jouées', icones: [[200, 'a2']] },
	{ id: 'wins', nom: 'Victoires', icones: [[1, 'bronze'], [100, 'gold']], titres: [[200, 'Mouton', true]] },
	{ id: 'pchelm', nom: 'Petit Chelem', aide: 'Gagner en ne perdant qu\'une vie', icones: [[50, 'a1']] },
	{ id: 'chelem', nom: 'Grand Chelem', aide: 'Gagner sans perdre une seule vie', icones: [[1, 'a0'], [30, 'sheep']] },
	{ id: 'good', nom: 'Majorités', aide: 'Réponses dans la majorité', titres: [[500, 'majoritaire']] },
	{ id: 'bad', nom: 'Minorités', aide: 'Réponses dans la minorité', titres: [[2000, 'minoritaire']] },
	{ id: 'unani1', nom: 'Unanimité à 10', aide: 'Au moins 10 joueurs en jeu, tous du même avis' },
	{ id: 'unani2', nom: 'Unanimité à 20', aide: 'Au moins 20 joueurs en jeu, tous du même avis' },
	{ id: 'unani3', nom: 'Mégunanimité', aide: 'La salle entière du même avis', icones: [[1, 'leader']] },
	{ id: 'eq', nom: 'Egalités', aide: 'Votre réponse est majoritaire à égalité avec une autre', titres: [[100, 'égalitaire']] },
	{ id: 'mdr1', nom: 'S\'amuse tout seul', aide: 'Seul à cliquer sur MDR' },
	{ id: 'mdr2', nom: 'Amusant', aide: 'De 2 à 4 joueurs cliquent sur MDR' },
	{ id: 'mdr3', nom: 'Rire général', aide: 'Au moins 5 joueurs cliquent sur MDR', icones: [[20, 'mdr']] },
	{ id: 'ten', nom: 'Seul contre Dix', aide: 'Au moins 10 joueurs du même avis, et vous' },
	{ id: 'twenty', nom: 'Seul contre Vingt', aide: 'Au moins 20 joueurs du même avis, et vous' },
	{ id: 'alone', nom: 'Seul contre Tous', aide: 'La salle entière du même avis, et vous', icones: [[1, 'alone']] },
];

// Trophées gagnés et titres, du meilleur au premier
export function recompenses(stats) {
	const icones = [], titres = [];
	for (const o of OBJECTIFS) {
		const n = stats[o.id] ?? 0;
		for (const [seuil, image] of o.icones ?? []) if (n >= seuil) icones.push({ image, nom: `${o.nom} x${seuil}` });
		for (const [seuil, texte, avant] of o.titres ?? []) if (n >= seuil) titres.push({ texte, avant: !!avant });
	}
	return { icones, titres };
}
