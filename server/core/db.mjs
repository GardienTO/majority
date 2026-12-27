// PostgreSQL : requêtes en $1, $2… et transactions
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { DATABASE_URL } from '../config.mjs';

const { INT8, NUMERIC, DATE } = pg.types.builtins;
pg.types.setTypeParser(INT8, Number);
pg.types.setTypeParser(NUMERIC, Number);
pg.types.setTypeParser(DATE, v => v);

let base = null;

export function openDb() {
	const pool = new pg.Pool({ connectionString: DATABASE_URL, max: 20, connectionTimeoutMillis: 10000, application_name: 'majority' });
	pool.on('error', e => console.error('Majority : PostgreSQL :', e.message));
	base = {
		query: (sql, p) => pool.query(sql, p),
		script: sql => pool.query(sql),
		async transaction(f) {
			const c = await pool.connect();
			let broken;
			try {
				await c.query('BEGIN');
				const r = await f(c);
				await c.query('COMMIT');
				return r;
			} catch (e) {
				await c.query('ROLLBACK').catch(x => broken = x);
				throw e;
			} finally {
				c.release(broken);
			}
		},
		close: () => pool.end(),
	};
}

// PGlite : PostgreSQL embarqué, pour les tests et « npm run solo »
export function usePglite(lite) {
	const parsers = { [INT8]: Number, [NUMERIC]: Number, [DATE]: v => v };
	base = {
		query: (sql, p) => lite.query(sql, p, { parsers }),
		script: sql => lite.exec(sql),
		transaction: f => lite.transaction(tx => f({ query: (sql, p) => tx.query(sql, p, { parsers }) })),
		close: () => lite.close(),
	};
}
export const closeDb = async () => base?.close();

const helpers = client => ({
	all: async (sql, ...p) => (await client().query(sql, p)).rows,
	one: async (sql, ...p) => (await client().query(sql, p)).rows[0] ?? null,
	val: async (sql, ...p) => Object.values((await client().query(sql, p)).rows[0] ?? {})[0] ?? null,
	// Nombre de lignes touchées
	exec: async (sql, ...p) => {
		const r = await client().query(sql, p);
		return r.rowCount ?? r.affectedRows ?? 0;
	},
});
export const db = helpers(() => base);
export const transaction = f => base.transaction(c => f(helpers(() => c)));

const schema = fs.readFileSync(path.join(import.meta.dirname, '../schema.sql'), 'utf8').replaceAll('\r', '');
const hash = crypto.createHash('sha256').update(schema).digest('hex');

export async function migrate() {
	await base.script(schema);
	await db.exec('INSERT INTO schema_sync (id, empreinte) VALUES (1, $1) ON CONFLICT (id) DO UPDATE SET empreinte = $1, le = now()', hash);
}
export async function schemaUpToDate() {
	try {
		return await db.val('SELECT empreinte FROM schema_sync WHERE id = 1') === hash;
	} catch (e) {
		if (e.code === '42P01') return false;
		throw e;
	}
}
