import { aide, creer, page, pagination, remplir } from './common.js';

page(true, d => remplir(...[
	creer('h1', { textContent: 'Le grand bêtisier' }),
	aide('Ce bêtisier rassemble les questions sur lesquelles les joueurs se sont le plus amusés :'),
	creer('table', { className: 'bestof' }, creer('tbody', {}, ...d.questions.map(q => creer('tr', {},
		creer('th', { textContent: q.question }),
		// La réponse la plus choisie d'abord
		...q.reponses.map((r, i) => [r, q.votes[i]]).sort((a, b) => b[1] - a[1]).map(([r, n], i) => creer('td', { className: 'a' + i },
			creer('div', { className: 'box' }, creer('div', { className: 'cpt', textContent: n }), creer('div', { className: 'a', textContent: r })))))))),
	pagination(d),
].filter(Boolean)));
