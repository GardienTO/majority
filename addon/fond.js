// En arrière-plan : lit les rendez-vous du site, et prévient quand la salle ouvre, même site fermé
import { heure, quand } from './dates.js';
import { aPrevoir, trier } from './rappels.js';
import { SITES } from './site.js';

const api = globalThis.browser ?? chrome;
const LECTURE = 5;   // minutes entre deux lectures

// Le site où le joueur est connecté, sinon le premier qui répond
async function demander() {
	let reponse = null;
	for (const site of SITES) {
		try {
			const r = await fetch(site + 'api/rendez-vous', { credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(15000) });
			const d = await r.json();
			if (!r.ok) reponse ??= { site, erreur: d.erreur };
			else if (d.moi) return { site, ...d };
			else if (!reponse?.rendezvous) reponse = { site, ...d };
		} catch { }
	}
	return reponse;
}
const TEXTES = {
	salle: r => ['La salle est ouverte !', `Votre partie de Majority commence à ${heure(r.debut)}.`],
	rappel: r => ['Rendez-vous Majority', `Votre partie commence ${quand(r.debut)}.`],
	annule: r => ['Rendez-vous annulé', `La partie de Majority prévue ${quand(r.debut)} est annulée.`],
};
function annoncer(cle, titre, message) {
	const options = { type: 'basic', iconUrl: api.runtime.getURL('icones/128.png'), title: titre, message };
	// La salle ouverte reste affichée jusqu'au clic ; Firefox ne connaît pas ce réglage
	if (cle.startsWith('salle') && api.runtime.getURL('').startsWith('chrome-extension:')) options.requireInteraction = true;
	return api.notifications.create(cle, options);
}

let file = Promise.resolve();
// Une mise à jour à la fois : deux en même temps annonceraient deux fois
const mettreAJour = () => file = file.then(tour, tour);
async function tour() {
	const lu = await demander(), avant = await api.storage.local.get({ etat: null, avance: 0, dits: {} });
	// Site injoignable : on se fie à la dernière lecture
	const etat = lu?.rendezvous ? { ...lu, le: Date.now() } : { ...avant.etat, site: lu?.site ?? avant.etat?.site ?? SITES[0], panne: lu?.erreur || 'Le site ne répond pas.' };
	const maintenant = Date.now(), dits = trier(avant.dits, maintenant), prevus = etat.moi ? aPrevoir(etat.rendezvous, avant.avance, dits, maintenant) : [];
	for (const { cle, quand: t, r } of prevus) if (t <= maintenant) {
		dits[cle] = maintenant;
		await annoncer(cle, ...TEXTES[cle.split(':')[0]](r));
	}
	await api.storage.local.set({ etat, dits });
	const suivant = prevus.find(x => x.quand > maintenant);
	if (suivant) await api.alarms.create('prochain', { when: suivant.quand + 500 });
	else await api.alarms.clear('prochain');
	const ouverte = etat.moi && etat.rendezvous.some(r => r.moi && r.etat === 'fixe' && maintenant >= new Date(r.debut) - 300000 && maintenant < +new Date(r.debut) + 60000);
	await api.action.setBadgeBackgroundColor({ color: '#798a00' });
	await api.action.setBadgeText({ text: ouverte ? '!' : '' });
	return etat;
}

api.alarms.onAlarm.addListener(mettreAJour);
api.runtime.onStartup.addListener(mettreAJour);
api.runtime.onInstalled.addListener(mettreAJour);
api.permissions.onAdded.addListener(mettreAJour);
api.notifications.onClicked.addListener(async cle => {
	const { etat } = await api.storage.local.get('etat');
	await api.tabs.create({ url: (etat?.site ?? SITES[0]) + 'rendez-vous' });
	await api.notifications.clear(cle);
});
// La fenêtre de l'addon
api.runtime.onMessage.addListener((m, qui, repondre) => {
	if (m === 'lire') mettreAJour().then(repondre);
	else if (m === 'essai') annoncer('essai', 'Les rappels fonctionnent !', 'Vous serez prévenu quand la salle d\'un rendez-vous ouvrira.').then(() => repondre(true), e => repondre(String(e)));
	else return;
	return true;
});
api.alarms.get('lire').then(a => a ?? api.alarms.create('lire', { periodInMinutes: LECTURE }));
