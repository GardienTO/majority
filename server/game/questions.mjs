// Questions de Studio Quiz et bêtisier d'origine : import en base et tirage
import crypto from 'node:crypto';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { db, transaction } from '../core/db.mjs';
import { genre } from './affinite.mjs';
import { FORMES, forme, majuscule, origines } from './draws.mjs';

const lire = nom => fs.readFileSync(new URL('../data/' + nom, import.meta.url));

async function siChange(nom, fichier, importer) {
	const brut = lire(fichier);
	const empreinte = crypto.createHash('sha256').update(brut).digest('hex');
	if (await db.val('SELECT empreinte FROM donnees_sync WHERE nom = $1', nom) === empreinte) return false;
	await transaction(async q => {
		await importer(q, JSON.parse(fichier.endsWith('.gz') ? zlib.gunzipSync(brut) : brut));
		await q.exec('INSERT INTO donnees_sync (nom, empreinte) VALUES ($1, $2) ON CONFLICT (nom) DO UPDATE SET empreinte = $2', nom, empreinte);
	});
	return true;
}

async function importerQuestions(q, liste) {
	const LOT = 2000;
	for (let i = 0; i < liste.length; i += LOT) {
		const lot = liste.slice(i, i + LOT).map(([question, reponse, etiquettes], k) => ({ id: i + k + 1, question, reponse, genre: genre(question), etiquettes }));
		await q.exec(`INSERT INTO questions (id, question, reponse, genre, etiquettes)
			SELECT id, question, reponse, genre, ARRAY(SELECT jsonb_array_elements_text(etiquettes))
			FROM jsonb_to_recordset($1::jsonb) AS t(id int, question text, reponse text, genre text, etiquettes jsonb)
			ON CONFLICT (id) DO UPDATE SET question = EXCLUDED.question, reponse = EXCLUDED.reponse, genre = EXCLUDED.genre, etiquettes = EXCLUDED.etiquettes`, JSON.stringify(lot));
	}
	await q.exec('DELETE FROM questions WHERE id > $1', liste.length);
}

// Questions et réponses vues telles quelles à l'époque : parties filmées, et bêtisier avec ses votes
async function importerTirages(q, filmes) {
	const liste = [...JSON.parse(lire('betisier.json')), ...filmes].map(t => ({ question: t.question, reponses: t.reponses, votes: t.votes ?? null }));
	const lignes = 'jsonb_to_recordset($1::jsonb) AS t(question text, reponses text[], votes int[])';
	await q.exec(`DELETE FROM tirages d WHERE NOT EXISTS (SELECT 1 FROM ${lignes} WHERE t.question = d.question AND t.reponses = d.reponses)`, JSON.stringify(liste));
	await q.exec(`INSERT INTO tirages (question, reponses, votes) SELECT question, reponses, votes FROM ${lignes} ON CONFLICT (question, reponses) DO UPDATE SET votes = EXCLUDED.votes`, JSON.stringify(liste));
}

async function importerBetisier(q, liste) {
	await q.exec('DELETE FROM betisier WHERE archive');
	await q.exec(`INSERT INTO betisier (question, reponses, votes, archive, le)
		SELECT question, ARRAY(SELECT jsonb_array_elements_text(reponses)), ARRAY(SELECT jsonb_array_elements_text(votes)::int), TRUE, le
		FROM jsonb_to_recordset($1::jsonb) AS t(question text, reponses jsonb, votes jsonb, le date) ON CONFLICT DO NOTHING`, JSON.stringify(liste));
}

// Renvoie les noms de ce qui a été importé
export async function importData() {
	const faits = [];
	if (await siChange('questions', 'questions.json.gz', importerQuestions)) faits.push('questions');
	if (await siChange('betisier', 'betisier.json', importerBetisier)) faits.push('bêtisier');
	if (await siChange('tirages', 'tirages.json', importerTirages)) faits.push('tirages d\'époque');
	formes = null;
	return faits;
}

const hasard = n => Math.floor(Math.random() * n);
const REPOS = '30 days';

// Un vrai tirage d'époque qui n'a pas resservi depuis un mois, avec les votes d'alors s'ils sont connus
async function tirageDEpoque(dejaVues) {
	const t = await db.one(`UPDATE tirages SET servi = now() WHERE id = (SELECT id FROM tirages WHERE (servi IS NULL OR servi < now() - $1::interval) AND question <> ALL($2::text[])
		ORDER BY servi NULLS FIRST, random() LIMIT 1) RETURNING question, reponses, votes`, REPOS, [...dejaVues]);
	if (!t) return null;
	const connues = await db.all('SELECT question, reponse, genre, etiquettes FROM questions WHERE question = $1 OR LOWER(reponse) = ANY($2::text[])', t.question, t.reponses.map(r => r.toLowerCase()));
	const inconnue = { genre: 'chose', etiquettes: [] };
	return {
		question: { question: t.question, genre: genre(t.question), etiquettes: connues.find(l => l.question === t.question)?.etiquettes ?? [] },
		sources: t.reponses.map(r => ({ ...inconnue, ...connues.find(l => l.reponse.toLowerCase() === r.toLowerCase()), brute: r, reponse: majuscule(r) })),
		votes: t.votes,
	};
}

let formes = null;
async function parForme() {
	const m = { toutes: [] };
	for (const f of FORMES) m[f] = [];
	for (const { id, question } of await db.all('SELECT id, question FROM questions WHERE active')) {
		m.toutes.push(id);
		m[forme(question)].push(id);
	}
	return m;
}
// À défaut, une question de la base et trois réponses choisies comme à l'origine : la bonne n'y est presque jamais
async function tirageNeuf(dejaVues) {
	const m = await (formes ??= parForme());
	const une = f => (l => l[hasard(l.length)])(m[f]?.length ? m[f] : m.toutes);
	const lire = id => db.one('SELECT id, question, reponse, genre, etiquettes FROM questions WHERE id = $1', id);
	for (let essai = 0; m.toutes.length > 3 && essai < 20; essai++) {
		const question = await lire(une());
		if (!question || dejaVues.has(question.question)) continue;
		const sources = [], textes = new Set();
		for (const f of origines(forme(question.question))) for (let k = 0; k < 10; k++) {
			const l = await lire(une(f)), t = l?.reponse.toLowerCase();
			if (!l || l.id === question.id || textes.has(t)) continue;
			textes.add(t);
			sources.push({ ...l, brute: l.reponse, reponse: majuscule(l.reponse) });
			break;
		}
		if (sources.length === 3) return { question, sources, votes: null };
	}
	throw new Error('aucune question en base : lancez « npm run db:sync »');
}

// dejaVues : textes des questions déjà posées dans la partie
export const tirer = async (dejaVues = new Set()) => await tirageDEpoque(dejaVues) ?? await tirageNeuf(dejaVues);
