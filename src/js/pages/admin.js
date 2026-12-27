// Administration : un onglet par sujet, et la fiche d'un joueur dans un volet à droite
import '../../css/admin.css';
import { $, creer, poster } from './common.js';
import { nombre } from './text.js';

const zone = $('#admin');
const ONGLETS = { tableau: ['Tableau de bord', tableau], joueurs: ['Joueurs', joueurs], parties: ['Parties', parties], moderation: ['Modération', moderation], betisier: ['Bêtisier', betisier], rendezvous: ['Rendez-vous', rendezvous],
	annonce: ['Annonce', annonce], reglages: ['Réglages', reglages], journal: ['Journal', journal] };

async function lire(vue, args = {}) {
	const r = await fetch(`api/admin/${vue}?${new URLSearchParams(Object.entries(args).filter(([, v]) => v !== '' && v != null))}`);
	const j = await r.json().catch(() => null);
	if (!r.ok) throw new Error(j?.erreur || 'Le serveur ne répond pas.');
	return j;
}
const agir = (action, corps) => poster('api/admin/' + action, corps);

const le = d => d ? new Date(d).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : 'jamais';
const jourFr = j => new Date(j + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
const pluriel = (n, mot) => `${nombre(n)} ${mot}${n > 1 ? 's' : ''}`;
const bloc = (titre, ...contenu) => creer('section', { className: 'block' }, creer('h2', { textContent: titre }), ...contenu);
const ligne = (nom, ...contenu) => creer('div', { className: 'line' }, creer('span', { textContent: nom }), ...contenu);
const champ = props => creer('input', props);
const erreurs = () => creer('p', { className: 'erreur' });
const choix = (options, valeur) => {
	const s = creer('select', {}, ...options.map(([v, t]) => creer('option', { value: v, textContent: t })));
	if (valeur !== undefined) s.value = valeur;
	return s;
};
const table = (titres, rangs, vide) => creer('div', { className: 'scroll' }, creer('table', { className: 'list' },
	creer('tr', {}, ...titres.map(t => creer('th', { textContent: t }))),
	...rangs.length ? rangs : [creer('tr', {}, creer('td', { colSpan: titres.length, className: 'empty', textContent: vide }))]));
const rang = (...cases) => creer('tr', {}, ...cases.map(c => creer('td', {}, c ?? '')));
function bouton(texte, action, ou, classe = '') {
	const b = creer('button', { type: 'button', textContent: texte, className: classe });
	b.onclick = async () => {
		b.disabled = true;
		if (ou) ou.textContent = '';
		try {
			await action();
		} catch (e) {
			if (ou) ou.textContent = e.message;
			else alert(e.message);
		}
		b.disabled = false;
	};
	return b;
}
const lienJoueur = (id, pseudo, apres) => {
	const a = creer('a', { href: '#', textContent: pseudo });
	a.onclick = e => {
		e.preventDefault();
		ouvrirFiche(id, apres);
	};
	return a;
};
const badge = (texte, classe) => creer('b', { className: 'badge ' + classe, textContent: texte });
const badges = j => [j.enligne && ['en ligne', ''], j.admin && ['admin', 'gold'], j.banni && ['banni', 'red'], j.muet_jusqu && ['muet', 'red']].filter(Boolean).map(b => badge(...b));
const rate = e => zone.replaceChildren(creer('p', { className: 'erreur', textContent: e.message }));
const pages = (d, aller) => creer('div', { className: 'pages' },
	creer('button', { type: 'button', textContent: '« Précédente', disabled: d.page <= 1, onclick: () => aller(d.page - 1).catch(rate) }),
	creer('span', { textContent: `Page ${d.page} sur ${d.pages} (${nombre(d.total)} au total)` }),
	creer('button', { type: 'button', textContent: 'Suivante »', disabled: d.page >= d.pages, onclick: () => aller(d.page + 1).catch(rate) }));
const segments = (options, etat, charger) => {
	const s = creer('div', { className: 'segments' });
	const dessiner = () => s.replaceChildren(...options.map(([v, t]) => creer('button', { type: 'button', textContent: t, className: etat.filtre === v ? 'current' : '', onclick: () => {
		etat.filtre = v;
		etat.p = 1;
		dessiner();
		charger().catch(rate);
	} })));
	dessiner();
	return s;
};
// Liste paginée : dessiner(d, encore) rend son contenu
async function liste(vue, dessiner, etat = {}) {
	const boite = creer('div');
	const charger = async () => {
		const d = await lire(vue, etat);
		boite.replaceChildren(...[dessiner(d, charger)].flat(), pages(d, p => {
			etat.p = p;
			return charger();
		}));
	};
	await charger();
	return [boite, charger];
}

// Une barre par jour ; le survol affiche la valeur du jour à côté du titre
function courbe(titre, serie) {
	const L = 400, H = 120, G = 30, B = 18, max = Math.max(4, ...serie.map(s => s[1])), pas = Math.ceil(max / 4), haut = pas * 4;
	const lg = (L - G) / serie.length, y = v => 6 + (H - B - 6) * (1 - v / haut);
	let s = '';
	for (let v = 0; v <= haut; v += pas) s += `<line class="grid-y" x1="${G}" x2="${L}" y1="${y(v)}" y2="${y(v)}"/><text x="${G - 5}" y="${y(v) + 3}" text-anchor="end">${nombre(v)}</text>`;
	serie.forEach(([j, n], i) => {
		const x = G + i * lg + 1, l = lg - 2, r = Math.min(4, l / 2, y(0) - y(n));
		s += `<g data-i="${i}"><rect class="zone" x="${x - 1}" y="0" width="${lg}" height="${H - B}"/>`
			+ (n ? `<path d="M${x},${y(0)}V${y(n) + r}q0,${-r} ${r},${-r}H${x + l - r}q${r},0 ${r},${r}V${y(0)}Z"/>` : '') + '</g>';
		if (i % 7 === 1) s += `<text x="${Math.min(x + l / 2, L - 13)}" y="${H - 4}" text-anchor="middle">${j.slice(8)}/${j.slice(5, 7)}</text>`;
	});
	const total = `${nombre(serie.reduce((a, x) => a + x[1], 0))} en 30 jours`;
	const info = creer('small', { textContent: total });
	const dessin = creer('div', { innerHTML: `<svg viewBox="0 0 ${L} ${H}" role="img" aria-label="${titre}">${s}</svg>` });
	dessin.onmousemove = e => {
		const g = e.target.closest('g');
		info.textContent = g ? `${jourFr(serie[g.dataset.i][0])} : ${nombre(serie[g.dataset.i][1])}` : total;
	};
	dessin.onmouseleave = () => info.textContent = total;
	return creer('section', { className: 'block chart' }, creer('h2', {}, titre, ' ', info), dessin,
		creer('details', {}, creer('summary', { textContent: 'Voir les valeurs' }), table(['Jour', 'Nombre'], serie.filter(x => x[1]).reverse().map(([j, n]) => rang(jourFr(j), nombre(n))), 'Rien sur 30 jours.')));
}
const taille = o => o > 1e9 ? (o / 1e9).toFixed(1).replace('.', ',') + ' Go' : Math.round(o / 1e6) + ' Mo';
const duree = s => s >= 86400 ? `${Math.floor(s / 86400)} j ${Math.floor(s % 86400 / 3600)} h` : `${Math.floor(s / 3600)} h ${Math.floor(s % 3600 / 60)} min`;

async function tableau() {
	const d = await lire('tableau'), c = d.courbes;
	const enJeu = d.salles.reduce((n, s) => n + s.humains.filter(j => j.present).length, 0);
	const tuile = (nom, valeur, detail) => creer('div', { className: 'tile' }, creer('span', { textContent: nom }), creer('strong', { textContent: valeur }), creer('small', { textContent: detail }));
	return [
		creer('div', { className: 'tiles' },
			tuile('Joueurs', nombre(d.joueurs), `${nombre(d.vus7)} venus en 7 jours, ${pluriel(d.bannis, 'banni')}`),
			tuile('En ligne', nombre(d.enligne), `${nombre(d.vus1)} venus en 24 h`),
			tuile('En partie', nombre(enJeu), `dans ${pluriel(d.salles.length, 'salle')}`),
			tuile('Parties finies', nombre(d.finies), `${nombre(d.finies1)} en 24 h, ${pluriel(d.annulees, 'annulée')}`),
			tuile('Questions posées', nombre(d.posees), `${nombre(d.questions)} en réserve`),
			tuile('Bêtisier', nombre(d.betisier), `dont ${nombre(d.betisier_neuf)} depuis l'ouverture`),
			tuile('Messages', nombre(d.messages), `dans ${pluriel(d.sujets, 'sujet')} du forum`)),
		creer('div', { className: 'charts' }, courbe('Parties', c.parties), courbe('Joueurs en partie', c.actifs), courbe('Inscriptions', c.inscriptions), courbe('Messages du forum', c.messages)),
		bloc('Serveur', creer('p', { textContent: `Node ${d.serveur.node}, démarré depuis ${duree(d.serveur.depuis)}, ${taille(d.serveur.memoire)} de mémoire, base de ${taille(d.base)}.` })),
	];
}

const vueJoueurs = { q: '', filtre: '', tri: 'visite', p: 1 };
async function joueurs() {
	const [boite, charger] = await liste('joueurs', (d, encore) => table(['Joueur', 'Points', 'Parties', 'Dernière visite', 'Inscription'], d.joueurs.map(j =>
		rang(creer('span', {}, lienJoueur(j.id, j.pseudo, encore), ...badges(j)), nombre(j.victoires), nombre(j.parties), le(j.visite), new Date(j.cree).toLocaleDateString('fr-FR'))), 'Aucun joueur.'), vueJoueurs);
	let attente;
	const q = champ({ type: 'search', placeholder: 'Chercher un pseudo', value: vueJoueurs.q, maxLength: 20 });
	q.oninput = () => {
		clearTimeout(attente);
		attente = setTimeout(() => {
			Object.assign(vueJoueurs, { q: q.value, p: 1 });
			charger().catch(rate);
		}, 250);
	};
	const tri = choix([['visite', 'Dernière visite'], ['cree', 'Inscription'], ['victoires', 'Points'], ['parties', 'Parties'], ['pseudo', 'Pseudo']], vueJoueurs.tri);
	tri.onchange = () => {
		Object.assign(vueJoueurs, { tri: tri.value, p: 1 });
		charger().catch(rate);
	};
	return [creer('div', { className: 'tools' }, q, creer('label', {}, 'Trier par ', tri)),
		segments([['', 'Tous'], ['enligne', 'En ligne'], ['actifs', 'Actifs (7 jours)'], ['inactifs', 'Inactifs (30 jours)'], ['admins', 'Admins'], ['muets', 'Muets'], ['bannis', 'Bannis']], vueJoueurs, charger), boite];
}

const ETATS = { cours: 'en cours', finie: 'finie', annulee: 'annulée' };
async function ouvrirFiche(id, apres) {
	const volet = creer('div', { className: 'panel' }, 'Chargement…');
	const fond = creer('div', { className: 'backdrop' }, volet);
	const touche = e => { if (e.key === 'Escape') fermer(); };
	const fermer = () => {
		fond.remove();
		removeEventListener('keydown', touche);
		apres?.()?.catch?.(rate);
	};
	addEventListener('keydown', touche);
	fond.onclick = e => { if (e.target === fond) fermer(); };
	document.body.append(fond);

	const dessiner = async (avis = '') => {
		const j = await lire('joueur', { id });
		const etat = creer('p', { className: 'status', textContent: avis }), erreur = erreurs();
		const faire = async (action, corps, phrase) => {
			await agir('joueur', { id, action, ...corps });
			await dessiner(phrase);
		};
		const b = (texte, action, classe) => bouton(texte, action, erreur, classe);
		const demander = (question, f) => async () => { if (confirm(question)) await f(); };
		const points = champ({ type: 'number', value: j.victoires, min: 0, max: j.parties }), pseudo = champ({ value: j.pseudo, maxLength: 20 });
		const heures = choix([[1, '1 heure'], [24, '1 jour'], [168, '7 jours'], [720, '30 jours'], [8760, '1 an']], 24);
		volet.replaceChildren(
			creer('div', { className: 'head' }, creer('img', { src: j.avatar, alt: '', width: 56, height: 56 }), creer('div', {}, creer('h1', {}, j.pseudo, ...badges(j)),
				creer('a', { href: 'user?id=' + id, textContent: 'Voir sa page' })), b('Fermer', async () => fermer())),
			etat, erreur,
			creer('dl', {}, ...[['Compte', j.etwin ? creer('a', { href: j.etwin, target: '_blank', rel: 'noopener', textContent: `n° ${id}, profil Eternaltwin` }) : `n° ${id}`], ['Inscription', le(j.cree)], ['Dernière visite', le(j.visite)],
				['Parties', `${pluriel(j.parties, 'jouée')}, ${pluriel(j.victoires, 'gagnée')}${j.enPartie ? ' (en partie en ce moment)' : ''}`],
				['Forum', pluriel(j.messages, 'message') + (j.muet_jusqu ? `, muet jusqu'au ${le(j.muet_jusqu)}` : '')]].flatMap(([k, v]) => [creer('dt', { textContent: k }), creer('dd', {}, v)])),
			creer('h2', { textContent: 'Compte' }),
			ligne('Points', points, b('Changer', () => faire('points', { n: points.value === '' ? null : +points.value }, 'Points changés.'))),
			ligne('Pseudo', pseudo, b('Changer', () => faire('pseudo', { pseudo: pseudo.value }, 'Pseudo changé.'))),
			ligne('Avatar', j.perso ? b('Retirer l\'avatar', () => faire('avatar', {}, 'Avatar retiré.'), 'light') : 'celui du site'),
			ligne('Rôle', j.admin ? b('Retirer le rôle d\'admin', () => faire('admin', { oui: false }, 'Rôle retiré.'), 'light')
				: b('Nommer admin', demander(`Donner tous les droits d'administration à ${j.pseudo} ?`, () => faire('admin', { oui: true }, 'Ce joueur est administrateur.')), 'light')),
			creer('h2', { textContent: 'Sanctions' }),
			ligne('Forum', ...j.muet_jusqu ? [b('Rendre la parole', () => faire('parole', { heures: 0 }, 'Parole rendue.'))] : [heures, b('Retirer la parole', () => faire('parole', { heures: +heures.value }, 'Ce joueur ne peut plus écrire.'), 'danger')]),
			ligne('Accès', j.banni ? b('Lever le bannissement', () => faire('bannir', { oui: false }, 'Bannissement levé.'))
				: b('Bannir', demander(`Bannir ${j.pseudo} ? Ce compte sera déconnecté tout de suite.`, () => faire('bannir', { oui: true }, 'Ce joueur est banni.')), 'danger')),
			ligne('Compte', b('Supprimer le compte…', async () => {
				const tape = prompt(`Tout sera effacé pour toujours : points, statistiques, messages et les sujets ouverts par ${j.pseudo}, réponses comprises.\n\nRecopiez le pseudo pour confirmer :`);
				if (tape === null) return;
				await agir('joueur', { id, action: 'supprimer', pseudo: tape });
				fermer();
			}, 'danger')),
			creer('h2', { textContent: 'Dernières parties' }),
			table(['Date', 'Questions', 'Résultat'], j.dernieres.map(p => rang(le(p.debut), p.questions, p.etat === 'finie' ? p.victoire ? 'gagnée' : 'perdue' : ETATS[p.etat])), 'Aucune.'),
			creer('h2', { textContent: 'Interventions des admins' }),
			table(['Date', 'Admin', 'Action'], j.journal.map(l => rang(le(l.le), l.admin, l.action)), 'Aucune.'));
	};
	await dessiner().catch(e => volet.replaceChildren(creer('p', { className: 'erreur', textContent: e.message }), bouton('Fermer', async () => fermer())));
}

const vueParties = { filtre: '', p: 1 };
const separer = l => l.flatMap((x, i) => i ? [', ', x] : [x]);
async function parties() {
	const [boite, charger] = await liste('parties', (d, encore) => [
		bloc('En ce moment', table(['Ouverte', 'État', 'En jeu', 'Joueurs (hors moutons)', ''], d.salles.map(s => rang(le(s.salle), (s.rdv ? 'rendez-vous, ' : '') + s.etat + (s.question ? ` n° ${s.question}` : ''), `${s.enJeu} sur ${s.places}`,
			creer('span', {}, ...separer(s.humains.map(j => creer('span', {}, lienJoueur(j.id, j.pseudo, encore), j.present ? '' : ' (absent)')))),
			bouton('Annuler', async () => {
				if (!confirm('Annuler cette partie ? Elle s\'arrête tout de suite et ne rapporte aucun point.')) return;
				await agir('partie', { salle: s.salle });
				await encore();
			}, null, 'danger'))), 'Personne ne joue.')),
		table(['Date', 'État', 'Questions', 'Joueurs (hors moutons)'], d.parties.map(p => rang(le(p.debut), p.etat === 'annulee' ? badge('annulée', 'red') : ETATS[p.etat], p.questions,
			creer('span', {}, ...separer(p.joueurs.map(j => creer('span', {}, lienJoueur(j.id, j.pseudo, encore), j.victoire ? badge('gagné', 'gold') : '')))))), 'Aucune partie.'),
	], vueParties);
	return [segments([['', 'Toutes'], ['finies', 'Finies'], ['annulees', 'Annulées']], vueParties, charger), boite];
}

async function moderation() {
	const [boite] = await liste('moderation', (d, encore) => [
		bloc('Joueurs sanctionnés', table(['Joueur', 'Sanction'], d.punis.map(j => rang(lienJoueur(j.id, j.pseudo, encore), j.banni ? 'banni' : `muet jusqu'au ${le(j.muet_jusqu)}`)), 'Personne.')),
		creer('h2', { textContent: 'Derniers messages du forum' }),
		table(['Date', 'Joueur', 'Message', ''], d.messages.map(m => rang(le(m.cree), m.joueur ? lienJoueur(m.joueur, m.pseudo, encore) : m.pseudo,
			creer('div', { className: 'forumtext' }, creer('a', { href: 'forum?t=' + m.sujet, textContent: m.titre }), creer('p', { textContent: m.texte.length > 400 ? m.texte.slice(0, 400) + '…' : m.texte })),
			m.relie ? 'Eternaltwin' : bouton('Effacer', async () => {
				if (!confirm(`Effacer ce message de ${m.pseudo} ?`)) return;
				await agir('message', { id: m.id });
				await encore();
			}, null, 'danger'))), 'Aucun message.'),
	]);
	return [boite];
}

async function betisier() {
	const [boite] = await liste('betisier', (d, encore) => table(['Date', 'Question', 'Réponses (votes)', 'Rires', ''], d.questions.map(x => rang(new Date(x.le).toLocaleDateString('fr-FR'), x.question,
		x.reponses.map((r, i) => `${r} (${x.votes[i]})`).join(', '), x.rires, bouton('Retirer', async () => {
			if (!confirm('Retirer cette question du bêtisier ?')) return;
			await agir('question', { id: x.id });
			await encore();
		}, null, 'danger'))), 'Aucune question ajoutée depuis l\'ouverture.'));
	return [creer('p', { textContent: 'Les questions qui ont fait rire la salle ici. Celles sauvées du site d\'origine ne sont pas dans cette liste.' }), boite];
}

async function rendezvous() {
	const [boite] = await liste('rendezvous', (d, encore) => table(['Date', 'État', 'Proposé par', 'Message', 'Inscrits', ''], d.rendezvous.map(r => {
		const passe = new Date(r.debut) < new Date();
		return rang(le(r.debut), r.etat === 'annule' ? badge('annulé', 'red') : passe ? 'passé' : 'à venir',
			r.joueur ? lienJoueur(r.joueur, r.pseudo, encore) : r.pseudo, r.texte, r.inscrits, r.etat === 'annule' || passe ? '' : bouton('Annuler', async () => {
				if (!confirm('Annuler ce rendez-vous ? Les inscrits le verront sur la page des rendez-vous.')) return;
				await agir('rendezvous', { id: r.id });
				await encore();
			}, null, 'danger'));
	}), 'Aucun rendez-vous.'));
	return [boite];
}

async function annonce() {
	const r = await lire('reglages');
	const texte = champ({ value: r.annonce, maxLength: 300, className: 'wide' }), raison = champ({ value: r.raison, maxLength: 300, className: 'wide', placeholder: 'Majority est fermé pour travaux. Revenez un peu plus tard !' });
	const e1 = erreurs(), e2 = erreurs(), avis = creer('p', { className: 'status' });
	const publier = async v => {
		await agir('reglages', { annonce: v });
		texte.value = v;
		avis.textContent = v ? 'Annonce publiée : elle s\'affiche à la prochaine page ouverte.' : 'Annonce retirée.';
	};
	return [
		bloc('Annonce', creer('p', { textContent: 'Affichée en haut de toutes les pages.' }), texte,
			creer('div', { className: 'actions' }, bouton('Publier', () => publier(texte.value.trim()), e1), bouton('Retirer', () => publier(''), e1, 'light')), avis, e1),
		bloc('Fermer le site', creer('p', { textContent: r.ferme ? 'Le site est fermé : seuls les administrateurs peuvent entrer.' : 'Pendant une fermeture, seuls les administrateurs entrent. Une partie déjà commencée peut se terminer.' }), raison,
			creer('div', { className: 'actions' }, bouton(r.ferme ? 'Rouvrir le site' : 'Fermer le site', async () => {
				if (!r.ferme && !confirm('Fermer le site à tous les joueurs ?')) return;
				await agir('reglages', { ferme: !r.ferme, raison: raison.value });
				await afficher();
			}, e2, r.ferme ? '' : 'danger')), e2),
	];
}

async function reglages() {
	const r = await lire('reglages');
	const GROUPES = {
		Parties: { joueurs: 'Joueurs pour lancer une partie (3 à 200)', joueursMax: 'Joueurs au plus dans une partie (3 à 200)', joueursRdv: 'Joueurs au plus dans la salle d\'un rendez-vous (3 à 200)', attente: 'Attente avant l\'arrivée des moutons (secondes)', question: 'Temps pour répondre (secondes, 5 à 300)' },
		Forum: { delaiForum: 'Attente entre deux messages (secondes)' },
	};
	const champs = {}, etat = creer('p', { className: 'status' }), erreur = erreurs();
	const moutons = champ({ type: 'checkbox', checked: r.moutons });
	const blocs = Object.entries(GROUPES).map(([g, l]) => bloc(g, ...Object.entries(l).map(([k, nom]) => ligne(nom, champs[k] = champ({ type: 'number', value: r[k], min: 0 })))));
	blocs[0].append(creer('label', { className: 'line' }, creer('span', { textContent: 'Des moutons complètent la salle' }), moutons));
	return [...blocs, creer('p', { textContent: 'Les changements comptent à partir de la prochaine salle d\'attente. Dès qu\'il y a assez de vrais joueurs, la partie part quand plus personne n\'arrive pendant 20 secondes, ou au bout de 2 minutes. Sinon, des moutons complètent la salle à la fin de l\'attente, ou à l\'heure du rendez-vous.' }),
		bouton('Enregistrer', async () => {
			etat.textContent = '';
			await agir('reglages', { moutons: moutons.checked, ...Object.fromEntries(Object.entries(champs).map(([k, c]) => [k, c.value === '' ? null : +c.value])) });
			etat.textContent = 'Réglages enregistrés.';
		}, erreur), etat, erreur];
}

async function journal() {
	const [boite] = await liste('journal', (d, encore) => table(['Date', 'Admin', 'Action', 'Joueur'], d.lignes.map(l => rang(le(l.le), l.admin, l.action, l.cible ? lienJoueur(l.cible, l.nom_cible, encore) : l.nom_cible)), 'Aucune action pour l\'instant.'));
	return [boite];
}

let tour = 0;
async function afficher() {
	const nom = Object.hasOwn(ONGLETS, location.hash.slice(1)) ? location.hash.slice(1) : 'tableau', moi = ++tour;
	$('#tabs').replaceChildren(...Object.entries(ONGLETS).map(([k, [t]]) => creer('a', { href: '#' + k, textContent: t, className: k === nom ? 'current' : '' })));
	try {
		const l = await ONGLETS[nom][1]();
		if (moi === tour) zone.replaceChildren(...l);
	} catch (e) {
		if (moi === tour) rate(e);
	}
}
addEventListener('hashchange', afficher);
afficher();
