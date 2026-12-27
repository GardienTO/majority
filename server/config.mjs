// Réglages : variables d'environnement, ou fichier .env (voir .env.example). PORT, WSS_PORT, SELF_URL, DATABASE_URL et
// ETERNALTWIN_* sont écrites par Katal, l'outil de mise en ligne d'Eternaltwin.
import fs from 'node:fs';
import path from 'node:path';

export const ROOT = path.resolve(import.meta.dirname, '..');
const AUTHOR = '6969408d-8faa-4884-b1d1-7bf9a3b7bff0';
const DEV_SECRET = 'dev_secret';
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const file = path.join(ROOT, '.env');
if (fs.existsSync(file)) process.loadEnvFile(file);

const die = msg => {
	console.error('Majority : ' + msg);
	process.exit(1);
};
// Entrée avec un simple pseudo, sans mot de passe : « npm run solo » et les tests. Eternaltwin et l'adresse du site sont alors facultatifs
export const LOCAL_LOGIN = process.env.MAJORITY_CONNEXION_LOCALE === 'true';

const env = (name, fallback) => process.env[name] || fallback || (LOCAL_LOGIN ? null : die(`${name} est obligatoire (voir .env.example).`));
const envUrl = (name, fallback) => {
	const v = env(name, fallback);
	if (v === null) return null;
	if (!/^https?:$/.test(URL.parse(v)?.protocol)) die(`${name} : adresse http(s) attendue.`);
	return v.replace(/\/+$/, '') + '/';
};

export const PORT = Number(env('PORT', '8080'));
export const WSS_PORT = Number(process.env.WSS_PORT) || PORT;
export const HOST = env('HOST', '127.0.0.1');
export const SITE = envUrl('SELF_URL');
// Chemin du site sur le domaine : « / » ou « /majority/ »
export const { origin: ORIGIN, pathname: BASE } = SITE ? new URL(SITE) : { origin: null, pathname: '/' };
export const SECURE = !!SITE?.startsWith('https:');
export const siteUrl = req => SITE ?? `${req.protocol}://${req.host}${BASE}`;
export const DATABASE_URL = env('DATABASE_URL');
if (LOCAL_LOGIN && SECURE) die('MAJORITY_CONNEXION_LOCALE est refusée en https : n\'importe qui entrerait sous n\'importe quel nom.');

const uri = envUrl('ETERNALTWIN_URL'), client = env('ETERNALTWIN_CLIENT_ID'), secret = env('ETERNALTWIN_CLIENT_SECRET');
export const ETERNALTWIN = uri && client && secret ? { uri, api: envUrl('MAJORITY_ETWIN_API', uri), client, secret, forum: process.env.MAJORITY_ETWIN_FORUM || null } : null;
if (ETERNALTWIN?.forum && !/^([a-z_][a-z0-9_]{0,31}|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$/.test(ETERNALTWIN.forum)) die('MAJORITY_ETWIN_FORUM : clé ou id d\'une section du forum d\'Eternaltwin attendu.');
const test = secret === DEV_SECRET;
if (test && SECURE) die('le secret Eternaltwin de développement est refusé en https.');

// En ligne, chacun choisit son nom : seuls les ids prouvent quelque chose. En local ou avec l'Eternaltwin de test, un nom
// suffit, et « premier » nomme le tout premier compte.
const admins = env('MAJORITY_ADMINS', AUTHOR).toLowerCase().split(',').map(x => x.trim()).filter(x => x && x !== 'aucun');
if (!test && !LOCAL_LOGIN && !admins.every(x => UUID.test(x))) die('MAJORITY_ADMINS : ids Eternaltwin attendus, séparés par des virgules.');
export const adminFromEnv = j => admins.includes(j.etwin_id) || (test || LOCAL_LOGIN && !j.etwin_id) && (admins.includes(j.pseudo.toLowerCase()) || j.id === 1 && admins.includes('premier'));

const number = (name, fallback, min, max) => {
	const v = process.env[name] ? Number(process.env[name]) : fallback;
	return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
};
// Règles du jeu, durées en millisecondes
export const RULES = {
	joueurs: number('MAJORITY_JOUEURS', 20, 3, 200),         // pour lancer une partie ; 50 à l'origine
	joueursMax: number('MAJORITY_JOUEURS_MAX', 50, 3, 200),  // au plus dans une partie ordinaire
	joueursRdv: number('MAJORITY_JOUEURS_RDV', 100, 3, 200), // au plus dans la salle d'un rendez-vous
	gagnants: 2,                                     // la partie s'arrête quand il reste ce nombre de joueurs, ou moins
	vies: 3,                                         // affichées « 2 vies » : la dernière est celle qu'on joue
	mdr: 5,                                          // rires par joueur et par partie
	questionsMax: 100,
	moutons: process.env.MAJORITY_MOUTONS !== 'false', // robots qui complètent la salle
	attente: number('MAJORITY_ATTENTE', 600, 1, 3600) * 1000, // sans moutons, le temps que de vrais joueurs arrivent
	renfort: 10000,                                  // arrivée des moutons, une fois l'attente finie
	renfortRdv: 30000,                               // la même à un rendez-vous : les retardataires ont encore une chance
	patience: 20000,                                 // assez de joueurs : on part quand plus personne n'arrive pendant ce temps
	patienceMax: 120000,                             // et de toute façon après celui-ci
	// Durées mesurées sur des parties d'époque filmées : le serveur d'origine avançait par pas d'une seconde
	question: number('MAJORITY_TEMPS_QUESTION', 30, 5, 300) * 1000,
	sursis: 1200,                                    // votes encore acceptés une fois le compte à rebours à zéro
	battement: 1010,                                 // quand tous ont voté, le résultat attend le prochain battement
	resultat: number('MAJORITY_TEMPS_RESULTAT', 6.18, 1, 60) * 1000,
	depart: number('MAJORITY_TEMPS_DEPART', 10, 1, 60) * 1000,
	absence: 10000,                                  // délai avant de quitter la salle d'attente après une coupure
};
