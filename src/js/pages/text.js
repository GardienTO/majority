// Mise en forme des messages du forum : **gras**, //italique//, __souligné__, ~~barré~~, ||spoiler||, > citation, ## titre, adresses, smileys
import { CODE, DES, TIRAGE } from '../common/dice.js';

export const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const nombre = v => Number(v).toLocaleString('fr-FR');

const SMILEYS = [
	[':lol:', 'lol'], [':cool:', 'cool'], [':evil:', 'evil'], [':mad:', 'mad'], [':cry:', 'cry'], [':huh:', 'huh'], [':oops:', 'redface'], [':idea:', 'idea'],
	[':!:', 'exclaim'], [':?:', 'question'], [':arrow:', 'arrow'], [':nooo:', 'nooo'], [':keepcool:', 'keepcool'], [':dontcare:', 'dontcare'], [':lookup:', 'lookup'],
	[':chart:', 'chart'], [':yeah:', 'yeah'], [':rolleyes:', 'rolleyes'], [':surprised:', 'surprised'], [':twisted:', 'twisted'], [':love:', 'love'], [':calim:', 'calim'],
	[':x:', 'cross'], [';D', 'wink2'], [':D', 'happy'], [':)', 'smile'], [';)', 'wink'], [':(', 'sad'], [':o', 'eek'], [':p', 'razz'], [':?', 'confused'],
];
export const BARRE_SMILEYS = SMILEYS.map(([code, im]) => [code, `img/smile/${im}.gif`]);
const IMAGES = new Map(BARRE_SMILEYS);
const CODES = new RegExp(SMILEYS.map(([c]) => c.replace(/[^\w]/g, '\\$&')).join('|'), 'g');
export const imageDe = code => `img/jeux/${DES.find(j => j[0] === code)[1]}.png`;
const tirage = (code, valeur) => `<span class="roll" title="${DES.find(j => j[0] === code)[2]}"><img src="${imageDe(code)}" alt="">${esc(valeur)}</span>`;
const ADRESSE = /https?:\/\/[^\s<>"{}|\u0001]+/gi;

// citations : { pseudo en minuscules : { id, pseudo } } ; apercu : message pas encore envoyé, donc sans tirage
export function mettreEnForme(texte, citations = {}, apercu = false) {
	// Liens et smileys attendent à l'abri : les « // » d'une adresse ne sont pas de l'italique
	const abri = [];
	const garder = html => `\u0001${abri.push(html) - 1}\u0001`;
	let h = String(texte).replace(/\u0001/g, '').replace(ADRESSE, u => {
		const fin = /[.,;:!?)'»*\]]*$/.exec(u)[0], url = u.slice(0, u.length - fin.length);
		return garder(`<a href="${esc(url)}" target="_blank" rel="noopener nofollow ugc">${esc(url.length > 70 ? url.slice(0, 55) + '…' + url.slice(-12) : url)}</a>`) + fin;
	});
	h = h.replace(TIRAGE, (m, code, valeur) => garder(tirage(code, valeur)));
	if (apercu) h = h.replace(CODE, (m, code) => garder(tirage(code.toLowerCase(), '?')));
	h = h.replace(CODES, c => garder(`<img src="${IMAGES.get(c)}" alt="${esc(c)}">`));
	h = h.replace(/(^|[^\p{L}\p{N}_@-])@([\p{L}\p{N}_-]{2,20})/gu, (m, avant, nom) => {
		const j = Object.hasOwn(citations, nom.toLowerCase()) && citations[nom.toLowerCase()];
		return j ? avant + garder(`<a href="user?id=${Number(j.id)}">@${esc(j.pseudo)}</a>`) : m;
	});
	h = esc(h)
		.replace(/^(?:&gt; .*(?:\n|$))+/gm, m => `<span class="quote">${m.trimEnd().replace(/^&gt; /gm, '')}</span>`)
		.replace(/^## (.+)\n?/gm, '<span class="posttitle">$1</span>')
		.replace(/\|\|([\s\S]+?)\|\|/g, '<span class="spoil" tabindex="0" title="Spoiler : cliquez pour le lire">$1</span>')
		.replace(/\*\*([\s\S]+?)\*\*/g, '<strong>$1</strong>')
		.replace(/\/\/([\s\S]+?)\/\//g, '<em>$1</em>')
		.replace(/~~([\s\S]+?)~~/g, '<s>$1</s>')
		.replace(/__([\s\S]+?)__/g, '<u>$1</u>')
		.replace(/\n/g, '<br>');
	return h.replace(/\u0001(\d+)\u0001/g, (m, i) => abri[i]);
}

export function quand(t) {
	const d = new Date(t), passe = Date.now() - d, heure = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
	const minuit = new Date();
	minuit.setHours(0, 0, 0, 0);
	if (passe < 60000) return 'à l\'instant';
	if (passe < 3600000) return `il y a ${Math.floor(passe / 60000)} min`;
	if (d >= minuit) return `aujourd'hui à ${heure}`;
	if (d >= minuit - 86400000) return `hier à ${heure}`;
	return 'le ' + d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: d.getFullYear() === minuit.getFullYear() ? undefined : 'numeric' }) + ` à ${heure}`;
}
