// La fenêtre ouverte par l'icône : les prochains rendez-vous et le réglage des rappels
import { quand } from './dates.js';
import { ORIGINES, SITES } from './site.js';

const api = globalThis.browser ?? chrome;
const $ = s => document.querySelector(s);
const creer = (nom, props, ...enfants) => {
	const e = Object.assign(document.createElement(nom), props);
	e.append(...enfants.filter(Boolean));
	return e;
};
const majuscule = s => s[0].toUpperCase() + s.slice(1);
const bouton = (texte, f) => creer('button', { type: 'button', className: 'principal', textContent: texte, onclick: f });
const ouvrir = adresse => async () => {
	await api.tabs.create({ url: adresse });
	close();
};

function carte(r, site) {
	const annule = r.etat === 'annule';
	return creer('section', { className: 'rdv' + (annule ? ' annule' : '') },
		creer('h2', { textContent: majuscule(quand(r.debut)) }),
		r.texte && creer('p', { textContent: r.texte }),
		annule ? creer('p', { className: 'etat', textContent: 'Annulé' })
			: creer('p', { className: r.moi ? 'oui' : 'note' }, r.moi && creer('img', { src: 'coche.png', alt: '' }), `${r.moi ? 'J\'y serai · ' : ''}${r.inscrits} inscrit${r.inscrits > 1 ? 's' : ''}`),
		r.ouvert && r.moi && bouton('La salle est ouverte : y aller', ouvrir(site + 'rendez-vous')));
}
function dessiner(etat) {
	const { site, moi, rendezvous, panne } = etat, l = [];
	if (panne) l.push(creer('p', { className: 'note', textContent: panne + (rendezvous ? ' Voici la dernière liste connue.' : '') }));
	if (rendezvous && !moi) l.push(creer('p', { textContent: 'Connectez-vous à Majority pour recevoir les rappels.' }), bouton('Se connecter', ouvrir(site)));
	if (rendezvous) l.push(...rendezvous.length ? rendezvous.map(r => carte(r, site)) : [creer('p', { className: 'note', textContent: 'Aucun rendez-vous pour l\'instant.' })]);
	if (moi || !rendezvous) l.push(bouton('Voir les rendez-vous', ouvrir(site + 'rendez-vous')));
	$('#liste').replaceChildren(...l);
}
const lire = async () => dessiner(await api.runtime.sendMessage('lire') ?? { site: SITES[0], panne: 'Le site ne répond pas.' });

const { avance } = await api.storage.local.get({ avance: 0 });
$('#avance').value = avance;
$('#avance').onchange = async e => {
	await api.storage.local.set({ avance: +e.target.value });
	await lire();
};
$('#essai').onclick = async () => {
	const r = await api.runtime.sendMessage('essai');
	$('#resultat').textContent = r === true ? 'Notification envoyée. Rien ne s\'affiche ? Autorisez les notifications du navigateur dans les réglages de votre ordinateur, et coupez le mode Ne pas déranger.' : 'Le navigateur a refusé la notification.';
};
// L'accès au site peut être refusé ou retiré par le joueur
if (await api.permissions.contains({ origins: ORIGINES })) await lire();
else $('#liste').replaceChildren(creer('p', { textContent: 'L\'addon a besoin de lire vos rendez-vous sur le site de Majority.' }),
	bouton('Autoriser', () => api.permissions.request({ origins: ORIGINES }).then(oui => oui && lire())));
