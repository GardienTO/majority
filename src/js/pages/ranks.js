import { aide, creer, page, pagination, remplir } from './common.js';

const ratio = j => (100 * j.victoires / j.parties).toFixed(1).replace(/\.0$/, '') + '%';

page(true, (d, p) => {
	const texte = aide();
	texte.innerHTML = 'Vous remportez <b>un point</b> au classement général à chacune de vos victoires !';
	const recherche = creer('form', { className: 'search', action: 'ranks' }, creer('input', { name: 'user', placeholder: 'Pseudo', maxLength: 20, required: true, ariaLabel: 'Pseudo' }),
		creer('button', { className: 'button', textContent: 'Chercher' }));
	remplir(...[
		creer('h1', { textContent: 'Classement Général' }), texte,
		d.introuvable ? creer('div', { className: 'warning', textContent: 'Ce joueur n\'est pas dans le classement.' }) : null,
		d.joueurs.length ? creer('table', { className: 'table ranks' },
			creer('thead', {}, creer('tr', {}, ...['', 'Joueur', 'Points', 'Parties', 'Ratio'].map(t => creer('th', { textContent: t })))),
			creer('tbody', {}, ...d.joueurs.map((j, i) => creer('tr', { className: j.id === (d.trouve ?? p.moi?.id) ? 'moi' : '' },
				creer('td', { className: 'first', textContent: d.debut + i + 1 }),
				creer('td', {}, creer('a', { href: 'user?id=' + j.id, textContent: j.pseudo })),
				...[j.victoires, j.parties, ratio(j)].map(t => creer('td', { textContent: t }))))))
			: creer('p', { className: 'vide', textContent: 'Personne n\'a encore fini de partie.' }),
		pagination(d), recherche,
	].filter(Boolean));
});
