import { BASE, adminFromEnv } from '../config.mjs';
import { db, transaction } from '../core/db.mjs';
import { HttpError } from '../core/errors.mjs';

export function createPlayer(nom, etwin = null) {
	return transaction(async q => {
		let base = String(nom).normalize('NFC').replace(/[^\p{L}\p{N}_ -]+/gu, '').trim().slice(0, 20);
		if (base.length < 2) base = 'Joueur';
		let pseudo = base;
		for (let i = 2; await q.val('SELECT 1 FROM joueurs WHERE LOWER(pseudo) = LOWER($1)', pseudo); i++) pseudo = base.slice(0, 20 - String(i).length) + i;
		return q.val('INSERT INTO joueurs (pseudo, etwin_id) VALUES ($1, $2) RETURNING id', pseudo, etwin);
	});
}

// Joueur d'une session : note sa visite, et le rôle donné par MAJORITY_ADMINS
export async function presentPlayer(id) {
	const j = await db.one('SELECT * FROM joueurs WHERE id = $1', id);
	if (!j || j.banni) return null;
	if (!j.admin && adminFromEnv(j)) {
		await db.exec('UPDATE joueurs SET admin = TRUE WHERE id = $1', id);
		j.admin = true;
	}
	if (!j.visite || Date.now() - new Date(j.visite) > 60000) await db.exec('UPDATE joueurs SET visite = now() WHERE id = $1', id);
	return j;
}
export const isAdmin = j => !!j?.admin && !j.banni;

// Ajoute des compteurs { stat: nombre } ; parties et victoires servent aussi au classement
export function addStats(joueur, compte) {
	const noms = Object.keys(compte);
	if (!noms.length) return;
	return transaction(async q => {
		await q.exec(`INSERT INTO stats (joueur, stat, nombre) SELECT $1::int, s, n FROM unnest($2::text[], $3::int[]) AS t(s, n)
			ON CONFLICT (joueur, stat) DO UPDATE SET nombre = stats.nombre + EXCLUDED.nombre`, joueur, noms, Object.values(compte));
		if (compte.plays || compte.wins) await q.exec('UPDATE joueurs SET parties = parties + $2, victoires = victoires + $3 WHERE id = $1', joueur, compte.plays ?? 0, compte.wins ?? 0);
	});
}

export async function statsOf(id) {
	return Object.fromEntries((await db.all('SELECT stat, nombre FROM stats WHERE joueur = $1', id)).map(l => [l.stat, l.nombre]));
}

export async function playerPage(moi, id) {
	const j = Number.isInteger(id) && await db.one('SELECT id, pseudo, victoires, parties, cree, avatar FROM joueurs WHERE id = $1 AND NOT banni', id);
	if (!j) throw new HttpError('Ce joueur n\'existe pas.', 404);
	return {
		...j, avatar: avatarUrl(j.id, j.avatar), perso: j.avatar > 0, moi: moi?.id === id, stats: await statsOf(id),
		messages: await db.val('SELECT COUNT(*)::int FROM forum_messages WHERE joueur = $1', id),
		place: j.parties ? 1 + await db.val(`SELECT COUNT(*)::int FROM joueurs WHERE parties > 0 AND NOT banni
			AND (victoires > $1 OR victoires = $1 AND (parties < $2 OR parties = $2 AND id < $3))`, j.victoires, j.parties, id) : null,
	};
}

// ---- Avatar

export const avatarUrl = (id, version) => BASE + (version ? `avatar/${id}?v=${version}` : 'img/avatar.gif');

// L'image est déjà réduite par la page : un JPEG de 110 x 110
function jpegAvatar(b) {
	if (b.length > 60000 || b[0] !== 0xFF || b[1] !== 0xD8) return false;
	for (let i = 2; i + 9 < b.length && b[i] === 0xFF; i += 2 + b.readUInt16BE(i + 2))
		if (b[i + 1] >= 0xC0 && b[i + 1] <= 0xC2) return b.readUInt16BE(i + 5) === 110 && b.readUInt16BE(i + 7) === 110;
	return false;
}
export async function setAvatar(joueur, image) {
	if (image === null) return transaction(async q => {
		await q.exec('DELETE FROM avatars WHERE joueur = $1', joueur);
		await q.exec('UPDATE joueurs SET avatar = 0 WHERE id = $1', joueur);
	});
	const b = Buffer.from(String(image).replace(/^data:image\/jpeg;base64,/, ''), 'base64');
	if (!jpegAvatar(b)) throw new HttpError('Cette image ne convient pas.');
	await transaction(async q => {
		await q.exec('INSERT INTO avatars (joueur, image) VALUES ($1, $2) ON CONFLICT (joueur) DO UPDATE SET image = $2', joueur, b);
		await q.exec('UPDATE joueurs SET avatar = GREATEST(avatar + 1, $2) WHERE id = $1', joueur, Math.floor(Date.now() / 1000));
	});
}
export const avatarImage = id => db.val('SELECT image FROM avatars WHERE joueur = $1', id);
