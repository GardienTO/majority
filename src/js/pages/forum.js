// forum : liste des sujets ; forum?t=sujet&p=page : un sujet ; forum?nouveau : écrire un sujet
import '../../css/forum.css';
import { DES } from '../common/dice.js';
import { $, charger, connexion, creer, poster, remplir } from './common.js';
import { BARRE_SMILEYS, esc, imageDe, mettreEnForme, quand } from './text.js';

const q = new URLSearchParams(location.search);
const racine = $('#page');
const html = (balise, className, innerHTML) => creer(balise, { className, innerHTML });
const lien = (href, textContent, className = '') => creer('a', { href, className, textContent });
const action = (texte, f, classe) => {
	const a = lien('#', texte, classe);
	a.onclick = e => {
		e.preventDefault();
		f();
	};
	return a;
};
const vert = (texte, ou) => typeof ou === 'string' ? lien(ou, texte, 'buttongreen') : action(texte, ou, 'buttongreen');
const plume = a => (a.prepend(creer('img', { src: 'img/forum/fwrite.gif', alt: '' }), ' '), a);
const joueur = m => m.joueur ? lien('user?id=' + m.joueur, m.pseudo) : m.pseudo;
const aller = adresse => location.href = adresse;
const recharger = () => location.reload();
const essayer = (url, corps) => poster('api/forum/' + url, corps).catch(e => alert(e.message));

const entete = titre => html('div', 'headforum', `<ul class="titlesforum"><li><a href="forum">Forums</a></li><li${titre ? '' : ' class="last"'}><a href="forum">Majority</a></li>`
	+ (titre ? `<li class="last">${esc(titre)}</li>` : '') + '</ul>');
// Rien si le joueur peut écrire ; sur le forum partagé, il doit aussi l'avoir permis à la connexion
const invitation = (d, sujet = '') => d.membre && !d.sansAcces ? null
	: creer('span', {}, lien(d.section ? 'auth/etwin?forum=' + sujet : './', d.membre ? 'Reconnectez-vous' : 'Connectez-vous'), d.membre ? ' en acceptant l\'écriture sur le forum.' : ' pour écrire sur le forum.');
const partage = url => url ? creer('p', { className: 'share' }, 'Forum partagé avec Eternaltwin · ', creer('a', { href: url, target: '_blank', rel: 'noopener', textContent: 'voir sur le site d\'Eternaltwin' })) : '';
const menu = (...l) => creer('ul', { className: 'menuforum' }, ...l.filter(Boolean).map(x => creer('li', { className: x.gauche ? 'left' : '' }, x.gauche ?? x)));

function pages(p, n, url) {
	if (n < 2) return '';
	const f = creer('div', { className: 'fpages' }, 'Page ');
	let dernier = 0;
	for (let i = 1; i <= n; i++) {
		if (i > 3 && i <= n - 3 && Math.abs(i - p) > 1) continue;
		if (dernier) f.append(i > dernier + 1 ? ', ..., ' : ', ');
		f.append(i === p ? creer('b', { textContent: i }) : lien(url(i), i, 'fpg'));
		dernier = i;
	}
	return f;
}

// ---- Éditeur : envoyer({ titre, texte }) renvoie faux si le serveur a refusé

function editeur({ nom = null, titre = null, texte = '', bouton = 'Envoyer', citations, envoyer, annuler }) {
	const champ = titre !== null ? creer('input', { className: 'field', value: titre, maxLength: 60, required: true, ariaLabel: 'Titre' }) : null;
	const zone = creer('textarea', { value: texte, maxLength: 4000, required: true, ariaLabel: 'Message' });
	const rendu = creer('div'), apercu = creer('div', { className: 'fpreview' }, creer('b', { textContent: 'Aperçu' }), rendu);
	const montrer = () => {
		apercu.hidden = !zone.value.trim();
		rendu.innerHTML = mettreEnForme(zone.value.trim(), citations, true);
	};
	zone.oninput = montrer;
	const ecrire = (t, d, f) => {
		zone.setRangeText(t, d, f, 'end');
		zone.focus();
		montrer();
	};
	const inserer = t => ecrire(t, zone.selectionStart, zone.selectionEnd);
	const entourer = marque => {
		const d = zone.selectionStart, choisi = zone.value.slice(d, zone.selectionEnd) || 'texte';
		ecrire(marque + choisi + marque, d, zone.selectionEnd);
		zone.setSelectionRange(d + marque.length, d + marque.length + choisi.length);
	};
	const citer = () => {
		const v = zone.value, d = v.lastIndexOf('\n', zone.selectionStart - 1) + 1, i = v.indexOf('\n', zone.selectionEnd), f = i < 0 ? v.length : i;
		ecrire((v.slice(d, f) || 'texte').replace(/^/gm, '> '), d, f);
	};
	const outil = (innerHTML, title, f) => Object.assign(action('', f), { innerHTML, title });
	const des = creer('div', { className: 'despanier', hidden: true }, ...DES.map(([code, , nom]) => creer('img', { src: imageDe(code), alt: nom, title: `${nom} : {${code}}`, onclick: () => inserer(`{${code}}`) })));
	const barre = creer('div', { className: 'formatbar' },
		outil('<b>G</b>', 'Gras : **texte**', () => entourer('**')), outil('<i>I</i>', 'Italique : //texte//', () => entourer('//')),
		outil('<u>S</u>', 'Souligné : __texte__', () => entourer('__')), outil('<s>B</s>', 'Barré : ~~texte~~', () => entourer('~~')),
		outil('<svg class="eye" viewBox="0 0 16 10"><path d="M1 5C3 2 5.4 .8 8 .8S13 2 15 5c-2 3-4.4 4.2-7 4.2S3 8 1 5z" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="8" cy="5" r="2.3" fill="currentColor"/></svg>',
			'Spoiler, caché tant qu\'on ne clique pas dessus : ||texte||', () => entourer('||')),
		outil('»', 'Citation : > au début de la ligne', citer),
		outil('<img src="img/jeux/des.gif" alt="Jeux de rôle">', 'Jeux de rôle : dés, lettres, pile ou face, cartes...', () => des.hidden = !des.hidden), des);
	const smileys = creer('div', { className: 'smileybar' }, ...BARRE_SMILEYS.map(([code, src]) => creer('img', { src, alt: code, title: code, onclick: () => inserer(code) })));
	const envoi = creer('button', { className: 'buttongreen', textContent: bouton });
	const pied = creer('div', { className: 'fpfoot' }, envoi, annuler ? action('Annuler', annuler) : null);
	const rang = (th, ...td) => creer('tr', {}, creer('th', { textContent: th }), creer('td', {}, ...td));
	const f = creer('form', {}, ...nom ? [creer('table', { className: 'forumreply' }, champ && rang('Titre', champ), rang(nom, zone, barre, smileys, apercu), rang('', pied))]
		: [champ && creer('p', {}, champ), zone, barre, smileys, apercu, pied].filter(Boolean));
	f.onsubmit = async e => {
		e.preventDefault();
		envoi.disabled = true;
		if (!await envoyer({ titre: champ?.value, texte: zone.value })) envoi.disabled = false;
	};
	f.zone = zone;
	montrer();
	return f;
}

// ---- Liste des sujets

function listeSujets(d) {
	racine.append(entete(), menu(
		d.sujets.some(s => s.nouveaux) && { gauche: vert('Tout est lu', async () => await essayer('tout-lu') && recharger()) },
		invitation(d) ?? plume(vert('Nouveau sujet', 'forum?nouveau'))));
	const corps = creer('tbody');
	for (const s of d.sujets) {
		const url = 'forum?t=' + s.id;
		const tr = creer('tr', { className: s.epingle ? 'sticky' : s.nouveaux || !d.membre ? 'treaded_false' : 'treaded_true' },
			creer('td', { className: 'title' }, s.ferme ? creer('img', { src: 'img/forum/locked.gif', alt: 'Fermé' }) : null, ' ', lien(url, s.titre, 'title')),
			creer('td', { className: 'msgcount' }, s.reponses + ' ', s.nouveaux ? creer('span', { className: 'fnew', textContent: '+' + s.nouveaux, title: 'Nouveaux messages' }) : null),
			creer('td', { className: 'user' }, joueur(s)),
			creer('td', { className: 'date', textContent: s.dernier ? `${s.dernier_pseudo}, ${quand(s.dernier)}` : '' }));
		tr.onclick = e => {
			if (!e.target.closest('a')) aller(url);
		};
		corps.append(tr);
	}
	const nav = () => pages(d.page, d.pages, p => 'forum?p=' + p);
	racine.append(nav(), creer('table', { className: 'nicetable' },
		html('thead', '', '<tr><th class="forummainth">Sujet</th><th class="forummesth">Rép.</th><th class="forumauthorth">Auteur</th><th class="forumdateth">Dernier message</th></tr>'), corps), nav(), partage(d.section));
}

// ---- Un sujet

function message(m, i, d) {
	const etoile = m.moderation ? creer('img', { src: 'img/forum/mode.gif', alt: '★', title: 'Modération' }) : m.admin ? creer('img', { src: 'img/forum/admin.gif', alt: '★', title: 'Administration' }) : null;
	const contenu = html('div', 'contentforum', mettreEnForme(m.texte, d.citations));
	if (m.modifie) contenu.append(creer('p', { className: 'edited', textContent: 'Modifié ' + quand(m.modifie) }));
	const liens = m.modifiable ? creer('span', { className: 'postacts' }, action('modifier', () => {
		if (contenu.querySelector('form')) return;
		const avant = [...contenu.childNodes];
		const ed = editeur({
			citations: d.citations, titre: m.premier ? d.sujet.titre : null, texte: m.texte, bouton: 'Enregistrer',
			envoyer: async c => await essayer('modifier', { id: m.id, ...c }) && (recharger(), true),
			annuler: () => contenu.replaceChildren(...avant),
		});
		contenu.replaceChildren(ed);
		ed.zone.focus();
	}), ...m.effacable ? [' · ', action('effacer', async () => {
		const r = confirm('Effacer ce message ?') && await essayer('effacer', { id: m.id });
		if (r) r.reste ? recharger() : aller('forum');
	})] : []) : null;
	const image = m.moderation ? 'img/mouton_avatar.png' : m.avatar;
	const photo = image && creer(m.moderation ? 'span' : 'a', { className: 'avatar40' + (m.moderation ? ' mouton' : ''), ...!m.moderation && { href: 'user?id=' + m.joueur } }, creer('span', { className: 'corneravatar40' }), creer('img', { src: image, alt: '', width: 40, height: 40 }));
	return creer('li', { className: i % 2 ? 'even' : '', id: 'm' + m.id }, creer('div', { className: 'msgcont' }, creer('div', { className: 'separator' },
		creer('div', { className: 'header' }, photo,
			creer('div', { className: 'writername' },
				creer('p', { className: 'name' }, etoile, etoile ? ' ' : null, joueur(m)),
				m.joueur ? creer('p', { className: 'second', title: 'Points au classement', textContent: m.victoires + (m.victoires > 1 ? ' points' : ' point') }) : null),
			creer('p', { className: 'date' }, m.cree ? quand(m.cree) : '', liens && creer('br'), liens)),
		contenu, creer('div', { className: 'clear' }))));
}

function pageSujet(d) {
	const s = d.sujet;
	document.title = s.titre + ' - Forum de Majority';
	const url = p => `forum?t=${s.id}&p=${p}`;
	const basculer = (quoi, oui, texte) => vert(texte, async () => await essayer(quoi, { id: s.id, oui }) && recharger());
	const vrai = s.id > 0, invite = vrai && invitation(d, s.id), peut = vrai && !invite && (!s.ferme || d.admin && !d.section), modere = d.admin && vrai;
	const reponse = peut && editeur({
		nom: 'Votre réponse', citations: d.citations,
		envoyer: async c => {
			const r = await essayer('repondre', { id: s.id, texte: c.texte });
			if (!r) return false;
			// Même adresse : il faut recharger pour voir le message
			if (Number(q.get('p')) === r.page) recharger();
			else aller(url(r.page));
			return true;
		},
	});
	const ul = creer('ul', { className: 'msg' });
	let separe = false;
	d.messages.forEach((m, i) => {
		if (m.nouveau && !separe && i) ul.append(creer('p', { className: 'fsep', textContent: 'Nouveaux messages' }));
		separe ||= m.nouveau;
		ul.append(message(m, i, d));
	});
	const nav = () => pages(d.page, d.pages, url);
	racine.append(entete(s.titre), menu(
		{ gauche: vert('« Sujets', 'forum') },
		s.ferme && creer('span', {}, creer('img', { src: 'img/forum/locked.gif', alt: '' }), ' Sujet fermé'),
		modere && (!s.url || s.epingle) && basculer('epingler', !s.epingle, s.epingle ? 'Détacher' : 'Épingler'), modere && !s.url && basculer('fermer', !s.ferme, s.ferme ? 'Rouvrir' : 'Fermer'),
		peut ? plume(vert('Répondre', () => {
			reponse.scrollIntoView({ block: 'center' });
			reponse.zone.focus();
		})) : invite), nav(), ul, nav(), reponse || '', partage(s.url));
	if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}

function nouveauSujet(p) {
	racine.append(entete('Nouveau sujet'), menu({ gauche: vert('« Sujets', 'forum') }));
	if (!p.moi) return racine.append(connexion(p));
	const invite = invitation(p.donnees);
	racine.append(invite ? creer('p', {}, invite) : editeur({
		nom: 'Message', titre: '', annuler: () => aller('forum'),
		envoyer: async c => {
			const r = await essayer('sujet', c);
			if (r) aller('forum?t=' + r.id);
			return !!r;
		},
	}));
}

const devoiler = e => e.target.closest?.('.spoil')?.classList.add('on');
racine.addEventListener('click', devoiler);
racine.addEventListener('keydown', e => e.key === 'Enter' && devoiler(e));
charger().then(p => {
	if (q.has('nouveau')) nouveauSujet(p);
	else if (p.donnees.sujet) pageSujet(p.donnees);
	else listeSujets(p.donnees);
}).catch(e => {
	console.error(e);
	remplir(creer('div', { className: 'warning', textContent: e.message }));
});
