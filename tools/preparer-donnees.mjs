// node tools/preparer-donnees.mjs <questions.json de Studio Quiz> <majority-betisier.csv> : écrit server/data/
// Questions : https://github.com/motion-twin/studioquiz (CC BY-NC-SA 4.0)
import fs from 'node:fs';
import zlib from 'node:zlib';

const [, , quiz, csv] = process.argv;
const sortie = nom => new URL('../server/data/' + nom, import.meta.url);
const net = s => s.replace(/\s+/g, ' ').trim();

// Le jeu tirait dans les 28 000 premières questions (sur 57 766) et jamais une question dont la réponse contient un chiffre :
// vérifié sur les 692 questions d'époque retrouvées (vidéos et bêtisier)
const DERNIERE = 28000;
// Longueurs les plus grandes vues dans le bêtisier d'origine : 90 pour une question, 20 pour une réponse
const vues = new Set(), questions = [];
for (const q of JSON.parse(fs.readFileSync(quiz, 'utf8')).slice(0, DERNIERE)) {
	const question = net(q.question), reponse = net(q.answers[0] ?? '');
	const cle = question.toLowerCase();
	if (!reponse || /\d/.test(reponse) || question.length > 90 || question.length < 8 || reponse.length > 20 || vues.has(cle)) continue;
	vues.add(cle);
	questions.push([question, reponse, q.tags ?? []]);
}
fs.writeFileSync(sortie('questions.json.gz'), zlib.gzipSync(JSON.stringify(questions), { level: 9 }));

function lireCsv(t) {
	const lignes = [];
	let ligne = [], champ = '', cite = false;
	for (let i = 0; i < t.length; i++) {
		const c = t[i];
		if (cite) {
			if (c !== '"') champ += c;
			else if (t[i + 1] === '"') champ += t[++i];
			else cite = false;
		} else if (c === '"') cite = true;
		else if (c === ';' || c === '\n') {
			ligne.push(champ.replace(/\r$/, ''));
			champ = '';
			if (c === '\n') lignes.push(ligne.splice(0));
		} else champ += c;
	}
	if (champ || ligne.length) lignes.push([...ligne, champ]);
	return lignes;
}
const betisier = lireCsv(fs.readFileSync(csv, 'utf8').replace(/^\ufeff/, '')).slice(1).filter(l => l[5]).map(l => ({
	question: net(l[0]), reponses: [l[1], l[3], l[5]].map(net), votes: [+l[2], +l[4], +l[6]], le: l[7].trim().split('/').reverse().join('-'),
}));
fs.writeFileSync(sortie('betisier.json'), '[\n' + betisier.map(b => '\t' + JSON.stringify(b)).join(',\n') + '\n]\n');
console.log(`${questions.length} questions, ${betisier.length} entrées de bêtisier`);
