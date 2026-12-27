// Rendez-vous : proposer une date, s'inscrire, et noter la partie dans son agenda
import '../../css/rendez-vous.css';
import { dans, quand } from '../common/dates.js';
import { aide, charger, creer, page, poster, remplir } from './common.js';

const majuscule = s => s[0].toUpperCase() + s.slice(1);
const erreur = creer('p', { className: 'erreur', role: 'alert' });
// Une action, puis la liste à jour
async function agir(action, corps) {
	erreur.textContent = '';
	try {
		await poster('api/rendez-vous/' + action, corps);
	} catch (e) {
		erreur.textContent = e.message;
	}
	await recharger();
}
async function recharger() {
	const p = await charger().catch(e => void (erreur.textContent = e.message));
	if (p) dessiner(p.donnees, p);
}

const venants = r => creer('div', { className: 'ligne' }, creer('span', { className: 'venants' },
	...r.joueurs.map(j => creer('a', { href: 'user?id=' + j.id, title: j.pseudo }, creer('img', { src: j.img, alt: j.pseudo, width: 24, height: 24 }))),
	r.inscrits > r.joueurs.length ? creer('span', { textContent: `+ ${r.inscrits - r.joueurs.length}` }) : null), creer('b', { textContent: r.inscrits ? `${r.inscrits} inscrit${r.inscrits > 1 ? 's' : ''}` : 'Personne pour l\'instant' }));

// Un seul bouton : le menu met en premier l'agenda le plus courant sur cet appareil
function boutonAgenda(r) {
	const fin = +new Date(r.debut) + 1800000, site = new URL('rendez-vous', location.href).href.split(/[?#]/)[0];
	const utc = d => new Date(d).toISOString().replace(/[-:]|\.\d+/g, ''), titre = 'Partie de Majority', details = `${r.texte ? r.texte + '\n' : ''}La salle ouvre 5 minutes avant : ${site}`;
	const ics = `rendez-vous/majority-${r.id}.ics`;
	const choix = {
		google: ['Google Agenda', 'https://calendar.google.com/calendar/render?' + new URLSearchParams({ action: 'TEMPLATE', text: titre, dates: `${utc(r.debut)}/${utc(fin)}`, details })],
		apple: ['Calendrier iPhone, iPad ou Mac', ics],
		windows: ['Outlook ou agenda de l\'ordinateur', ics],
		outlook: ['Outlook.com', 'https://outlook.live.com/calendar/0/deeplink/compose?' + new URLSearchParams({ path: '/calendar/action/compose', rru: 'addevent', subject: titre, startdt: new Date(r.debut).toISOString(), enddt: new Date(fin).toISOString(), body: details })],
	};
	const ici = /iPhone|iPad|Mac/.test(navigator.userAgent) ? 'apple' : /Windows/.test(navigator.userAgent) ? 'windows' : 'google';
	const menu = creer('details', { className: 'agenda' }, creer('summary', {}, creer('img', { src: 'img/icons/carnet.gif', alt: '' }), 'Ajouter à mon agenda'),
		creer('div', {}, ...[ici, ...Object.keys(choix).filter(k => k !== ici)].map(k => {
			const [textContent, href] = choix[k];
			const a = creer('a', { textContent, href, ...href !== ics && { target: '_blank', rel: 'noopener' } });
			// Surtout pas « onclick = () => menu.open = false » : renvoyer false annule le clic, et le lien ne s'ouvre pas
			a.addEventListener('click', () => {
				menu.open = false;
				menu.parentNode.querySelector('.note')?.remove();
				// L'iPhone ouvre son agenda tout seul ; ailleurs, le fichier est téléchargé
				if (href === ics && !/iPhone|iPad/.test(navigator.userAgent)) menu.after(creer('p', { className: 'note', role: 'status', textContent: 'Ouvrez le fichier téléchargé pour ajouter la date à votre agenda.' }));
			});
			return a;
		})));
	return menu;
}
// Un clic ailleurs, ou Échap, referme le menu
const fermerMenus = garde => document.querySelectorAll('.agenda[open]').forEach(m => m === garde || (m.open = false));
document.addEventListener('click', e => fermerMenus(e.target.closest?.('.agenda')));
document.addEventListener('keydown', e => e.key === 'Escape' && fermerMenus());

function pied(r) {
	const e = creer('p', { className: 'pied' }, 'Proposé par ', r.pseudo ? creer('a', { href: 'user?id=' + r.joueur, textContent: r.pseudo }) : 'un joueur parti');
	if (r.annulable) e.append(creer('button', { type: 'button', textContent: 'Annuler', onclick: () => {
		if (confirm('Annuler ce rendez-vous ?')) r.amoi ? agir('annuler', { id: r.id }) : poster('api/admin/rendezvous', { id: r.id }).then(recharger, x => erreur.textContent = x.message);
	} }));
	else if (r.bloque) e.append(creer('span', { textContent: 'Trop d\'inscrits pour annuler', title: 'Vous pouvez vous désinscrire : la partie aura lieu sans vous.' }));
	return e;
}
const mot = r => r.texte ? creer('p', { className: 'texte', textContent: r.texte }) : null;

function actions(r, p) {
	const passe = new Date(r.debut) <= new Date();
	if (r.ouvert && p.moi) return [creer('button', { type: 'button', className: 'gros oui', textContent: 'Entrer dans la salle', onclick: () => poster('api/jouer', { rdv: r.id }).then(() => location.href = 'play', x => erreur.textContent = x.message) })];
	if (passe) return [creer('p', { className: 'note', textContent: 'La partie a commencé.' })];
	if (!p.moi) return [creer('a', { className: 'gros', href: './', textContent: 'Se connecter pour venir' })];
	const b = creer('button', { type: 'button', className: 'gros' + (r.moi ? ' oui' : ''), title: r.moi ? 'Cliquez pour vous désinscrire' : '', ariaPressed: String(r.moi) }, creer('img', { src: `img/icons/check${r.moi ? 'On' : 'Off'}.png`, alt: '' }), 'J\'y serai');
	b.onclick = () => {
		b.disabled = true;
		agir('venir', { id: r.id, oui: !r.moi });
	};
	return r.moi ? [b, boutonAgenda(r)] : [b];
}
function carte(r, p) {
	const date = majuscule(quand(r.debut)), annule = r.etat === 'annule';
	return creer('section', { className: 'rdv ' + r.etat }, ...[
		creer('h3', {}, annule ? creer('s', { textContent: date }) : date),
		annule ? creer('p', { className: 'erreur', textContent: 'Rendez-vous annulé' }) : /^(aujourd|demain)/i.test(date) ? null : creer('p', { className: 'note', textContent: majuscule(dans(r.debut)) }),
		mot(r), ...annule ? [] : [venants(r), creer('div', { className: 'actions' }, ...actions(r, p))], pied(r),
	].filter(Boolean));
}

const deux = n => String(n).padStart(2, '0');
const jourIso = d => `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
// Gardé d'un affichage à l'autre : s'inscrire ailleurs n'efface pas une proposition en cours d'écriture
let proposition = null;
function formulaire() {
	const jour = creer('input', { type: 'date', min: jourIso(new Date()), max: jourIso(new Date(Date.now() + 59 * 86400000)), required: true, ariaLabel: 'Date' });
	const h = creer('select', { ariaLabel: 'Heure' }, ...Array.from({ length: 48 }, (_, n) => creer('option', { value: n * 30, textContent: `${n >> 1} h${n % 2 ? ' 30' : ''}` })));
	h.value = 21 * 60;
	const texte = creer('input', { maxLength: 100, placeholder: 'Un petit mot (facultatif)', className: 'mot', ariaLabel: 'Un petit mot' });
	const e = creer('p', { className: 'erreur', role: 'alert' }), envoi = creer('button', { className: 'gros oui', textContent: 'Proposer' });
	const f = creer('form', {}, creer('div', { className: 'champs' }, jour, ' à ', h, texte, envoi), e);
	f.onsubmit = async x => {
		x.preventDefault();
		e.textContent = '';
		envoi.disabled = true;
		try {
			const [a, m, j] = jour.value.split('-').map(Number);
			await poster('api/rendez-vous/proposer', { date: +new Date(a, m - 1, j, 0, +h.value), texte: texte.value });
			proposition = null;
			await recharger();
		} catch (y) {
			e.textContent = y.message;
		}
		envoi.disabled = false;
	};
	return creer('details', { className: 'proposer' }, creer('summary', { className: 'gros', textContent: 'Proposer un rendez-vous' }), f);
}

let reveil;
function dessiner(d, p) {
	const mien = r => r.moi || r.amoi, cartes = l => l.map(r => carte(r, p));
	const miens = cartes(d.rendezvous.filter(mien)), autres = cartes(d.rendezvous.filter(r => !mien(r)));
	if (d.propose) miens.push(proposition ??= formulaire());
	const partie = (titre, l, vide) => l.length || vide ? [creer('h2', { className: 'partie', textContent: titre }), l.length ? creer('div', { className: 'cartes' }, ...l) : creer('p', { className: 'vide', textContent: vide })] : [];
	remplir(...[
		creer('h1', { textContent: 'Rendez-vous' }),
		aide('Envie de jouer entre vrais joueurs ? Donnez-vous rendez-vous ! La salle ouvre 5 minutes avant, il y a de la place pour tout le monde, et les moutons ne viennent que s\'il manque des joueurs.'),
		erreur,
		...p.moi ? partie('Mes rendez-vous', miens) : [],
		...partie(p.moi ? 'Les autres rendez-vous' : 'À venir', autres, d.rendezvous.length ? 'Rien d\'autre pour l\'instant.' : 'Aucun rendez-vous pour l\'instant.'),
		p.moi ? null : creer('p', { className: 'vide' }, creer('a', { href: './', textContent: 'Connectez-vous' }), ' pour vous inscrire ou proposer une date.'),
		creer('p', { className: 'fuseau', textContent: 'Les heures sont celles de votre appareil.' }),
	].filter(Boolean));
	// La page restée ouverte se met à jour quand une salle ouvre ou qu'une partie commence
	clearTimeout(reveil);
	const suite = d.rendezvous.flatMap(r => r.etat === 'fixe' ? [new Date(r.debut) - 300000, +new Date(r.debut), +new Date(r.debut) + 60000] : []).filter(t => t > Date.now());
	if (suite.length) reveil = setTimeout(recharger, Math.min(Math.min(...suite) - Date.now() + 1000, 2 ** 31 - 1));
}
page(true, dessiner);
