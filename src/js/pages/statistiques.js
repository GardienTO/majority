import { OBJECTIFS, recompenses } from '../common/objectifs.js';
import { aide, creer, poster } from './common.js';

const recharger = f => f.then(() => location.reload(), e => alert(e.message));
async function envoyerAvatar(fichier) {
	// Pas d'adresse blob: ici, la politique de sécurité du site la refuse aux images
	const im = await createImageBitmap(fichier).catch(() => null);
	if (!im) return alert('Cette image ne peut pas être lue. Essayez un fichier PNG, JPEG, GIF ou WebP.');
	const c = creer('canvas', { width: 110, height: 110 }), g = c.getContext('2d'), s = Math.min(im.width, im.height);
	g.imageSmoothingQuality = 'high';
	g.fillStyle = '#fff';
	g.fillRect(0, 0, 110, 110);
	g.drawImage(im, (im.width - s) / 2, (im.height - s) / 2, s, s, 0, 0, 110, 110);
	await recharger(poster('api/avatar', { image: c.toDataURL('image/jpeg', 0.88) }));
}
function photo(j) {
	const e = creer('div', { className: 'photo' }, creer('img', { src: j.avatar, alt: '' }));
	if (!j.moi) return e;
	const fichier = creer('input', { type: 'file', accept: 'image/*', hidden: true, onchange: () => fichier.files[0] && envoyerAvatar(fichier.files[0]) });
	const lien = (textContent, f) => creer('a', { href: '#', textContent, onclick: x => {
		x.preventDefault();
		f();
	} });
	e.append(lien('Changer d\'avatar', () => fichier.click()), ...j.perso ? [' · ', lien('Retirer', () => confirm('Retirer votre avatar ?') && recharger(poster('api/avatar', { image: null })))] : [], fichier);
	return e;
}
const fiche = j => creer('div', { className: 'fiche' }, photo(j), creer('dl', {}, ...[
	['Inscription', new Date(j.cree).toLocaleDateString('fr-FR')], ['Classement', j.place ? (j.place === 1 ? '1er' : j.place + 'e') : 'aucune partie'], ['Points', j.victoires], ['Parties', j.parties], ['Messages sur le forum', j.messages],
].flatMap(([t, v]) => [creer('dt', { textContent: t }), creer('dd', { textContent: v })])));

/** `sobre` : la page d'origine, sans avatar ni fiche, où l'on arrive en quittant une partie */
export function statistiques(j, sobre = false) {
	const { icones, titres } = recompenses(j.stats);
	const lignes = OBJECTIFS.filter(o => j.stats[o.id]).sort((a, b) => j.stats[b.id] - j.stats[a.id]);
	document.title = `${j.pseudo} - Majority !`;
	const h1 = creer('h1', {}, 'Statistiques de ', creer('span', { textContent: j.pseudo }));
	const recompense = icones.length || titres.length ? creer('div', { className: 'trophees' },
		...icones.map(i => creer('img', { src: `img/icons/${i.image}.png`, alt: i.nom, title: i.nom })),
		...titres.map(t => creer('span', { className: 'titre', textContent: t.avant ? `${t.texte} ${j.pseudo}` : `${j.pseudo} ${t.texte}` }))) : null;
	const tableau = lignes.length ? creer('table', { className: 'table stats' }, creer('tbody', {},
		...lignes.map(o => creer('tr', {}, creer('th', { textContent: o.nom, title: o.aide ?? '' }), creer('td', { textContent: 'x' + j.stats[o.id] })))))
		: creer('p', { className: 'vide', textContent: 'Aucune partie jouée pour l\'instant.' });
	const conseil = aide('Les statistiques sont collectées au cours de chaque partie. Augmentez-les pour pouvoir débloquer des trophées et des titres !');
	if (sobre) return [h1, conseil, recompense, tableau].filter(Boolean);
	return [h1, creer('div', { className: 'profil' }, fiche(j), creer('div', {}, recompense, tableau)), conseil];
}
