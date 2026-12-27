// npm run solo : tout le jeu en local, sans PostgreSQL ni Eternaltwin (base embarquée gardée dans data/)
import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';

process.env.MAJORITY_CONNEXION_LOCALE = 'true';
process.env.HOST = '127.0.0.1';
process.env.MAJORITY_ADMINS ||= 'premier';
for (const nom of ['SELF_URL', 'WSS_PORT', 'ETERNALTWIN_URL']) process.env[nom] = '';
const { PORT, ROOT } = await import('../server/config.mjs');
const { usePglite, closeDb, migrate } = await import('../server/core/db.mjs');
const { importData } = await import('../server/game/questions.mjs');
const { startServer } = await import('../server/server.mjs');

const dossier = path.join(ROOT, 'data');
fs.mkdirSync(dossier, { recursive: true });
usePglite(await PGlite.create(path.join(dossier, 'solo')));
await migrate();
await importData();
const s = await startServer(PORT);
console.log(`Majority en solo : http://localhost:${s.port}/ (Ctrl+C pour arrêter)`);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => {
	await s.close();
	await closeDb();
	process.exit(0);
});
