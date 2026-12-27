import { heure, quand } from '../common/dates.js';
import { $, charger, connexion, creer, poster } from './common.js';

const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
charger().then(p => {
	const d = p.donnees;
	$('#nb').textContent = $('#assez').textContent = d.joueurs;
	$('#max').textContent = d.joueursMax;
	$('#plus').hidden = d.joueursMax <= d.joueurs;
	$('#vies').textContent = d.vies;
	$('#moutons').hidden = !d.moutons;
	$('#attente').textContent = d.attente >= 60 ? pluriel(Math.round(d.attente / 60), 'minute') : pluriel(d.attente, 'seconde');
	if (d.enLigne) $('#enligne').textContent = d.enLigne > 1 ? `${d.enLigne} joueurs en ligne` : '1 joueur en ligne';
	// Une seule ligne : le prochain rendez-vous
	const lien = textContent => creer('a', { href: 'rendez-vous', textContent });
	if (d.rdv) $('#rdv').append(...d.rdv.ouvert ? [`Rendez-vous de ${heure(d.rdv.debut)} : `, lien('la salle est ouverte !')] : ['Prochain rendez-vous : ', lien(quand(d.rdv.debut)), d.rdv.inscrits ? `, ${d.rdv.inscrits} inscrit${d.rdv.inscrits > 1 ? 's' : ''}` : '']);
	$('#rdv').hidden = !$('#rdv').hasChildNodes();
	if (d.ferme) $('#entree').before(Object.assign(document.createElement('p'), { className: 'warning', textContent: d.ferme }));
	if (!p.moi) return $('#entree').replaceChildren(connexion(p));
	const erreur = e => $('#entree').append(Object.assign(document.createElement('p'), { className: 'erreur', textContent: e.message }));
	$('#entree a').onclick = async e => {
		e.preventDefault();
		await poster('api/jouer').then(() => location.href = 'play', erreur);
	};
}).catch(e => $('#entree').textContent = e.message);
