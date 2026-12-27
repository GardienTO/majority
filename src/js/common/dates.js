// Dates des rendez-vous, à l'heure de l'appareil
const JOUR = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const cle = d => d.toDateString();
export const heure = d => (d = new Date(d), d.getHours() + ' h' + (d.getMinutes() ? ' ' + String(d.getMinutes()).padStart(2, '0') : ''));
export function jour(d) {
	d = new Date(d);
	const demain = new Date();
	if (cle(d) === cle(demain)) return 'aujourd\'hui';
	demain.setDate(demain.getDate() + 1);
	return cle(d) === cle(demain) ? 'demain' : JOUR.format(d).replace(/ 1 /, ' 1er ');
}
export const quand = d => `${jour(d)} à ${heure(d)}`;
export function dans(d) {
	const minuit = x => new Date(x).setHours(0, 0, 0, 0);
	return new Intl.RelativeTimeFormat('fr', { numeric: 'auto' }).format(Math.round((minuit(d) - minuit(Date.now())) / 86400000), 'day');
}
