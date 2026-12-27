// npm run db:sync : crée ou met à jour les tables, puis importe les questions et le bêtisier
import { closeDb, migrate, openDb } from './core/db.mjs';
import { importData } from './game/questions.mjs';

openDb();
try {
	await migrate();
	const r = await importData();
	console.log('Majority : base à jour' + (r.length ? ` (importé : ${r.join(', ')}).` : '.'));
} catch (e) {
	console.error('Majority : base impossible à mettre à jour :', e.message || e.code);
	process.exitCode = 1;
}
await closeDb();
