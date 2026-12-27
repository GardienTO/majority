// Commun à toutes les pages : joueur connecté, connexion, messages

export const nom = document.body.dataset.page;
export const $ = s => document.querySelector(s);
export function creer(balise, props = {}, ...enfants) {
	const e = Object.assign(document.createElement(balise), props);
	e.append(...enfants.filter(x => x != null));
	return e;
}
export async function poster(action, corps = {}) {
	const r = await fetch(action, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Majority': '1' }, body: JSON.stringify(corps) });
	const j = await r.json().catch(() => null);
	if (!r.ok) throw new Error(j?.erreur || 'Le serveur ne répond pas.');
	return j;
}
export async function charger() {
	const r = await fetch(`api/page/${nom}${location.search}`);
	const j = await r.json().catch(() => null);
	if (!r.ok) throw new Error(j?.erreur || 'Le serveur ne répond pas.');
	return j;
}

// Barre rouge du haut : écrite par le serveur
const sortie = $('#deconnexion');
if (sortie) sortie.onclick = async e => {
	e.preventDefault();
	await poster('api/deconnexion').catch(() => { });
	location.href = './';
};

export function connexion(p) {
	const boite = creer('div', { className: 'connexion' });
	if (p.etwin) boite.append(creer('a', { className: 'button long', href: 'auth/etwin', textContent: 'Jouer avec Eternaltwin' }));
	if (p.locale) {
		const champ = creer('input', { placeholder: 'Pseudo', maxLength: 20, required: true, ariaLabel: 'Pseudo' });
		const erreur = creer('p', { className: 'erreur' });
		const f = creer('form', {}, champ, creer('button', { className: 'button long', textContent: 'Entrer (connexion locale)' }), erreur);
		f.onsubmit = async e => {
			e.preventDefault();
			try {
				await poster('api/connexion-locale', { pseudo: champ.value });
				location.href = './';
			} catch (x) {
				erreur.textContent = x.message;
			}
		};
		boite.append(f);
	}
	if (!p.etwin && !p.locale) boite.append(creer('p', { textContent: 'Aucune connexion n\'est configurée sur ce serveur.' }));
	return boite;
}

export const aide = (...contenu) => creer('div', { className: 'help' }, ...contenu);
export function remplir(...contenu) {
	($('#page') ?? $('#jeu')).replaceChildren(...contenu);
}
// Page à charger ; ouverte : visible sans compte
export async function page(ouverte, afficher) {
	try {
		const p = await charger();
		if (!ouverte && !p.moi) return remplir(creer('div', { className: 'warning' }, 'Connectez-vous pour continuer.'), connexion(p));
		await afficher(p.donnees, p);
	} catch (e) {
		console.error(e);
		remplir(creer('div', { className: 'warning', textContent: e.message }));
	}
}

export function pagination({ page: n, pages }) {
	if (pages < 2) return null;
	const lien = (p, texte) => p < 1 || p > pages ? creer('span') : creer('a', { href: '?page=' + p, textContent: texte });
	return creer('div', { className: 'pagination' }, lien(n - 1, '« Précédent'), creer('span', { textContent: `Page ${n} / ${pages}` }), lien(n + 1, 'Suivant »'));
}
