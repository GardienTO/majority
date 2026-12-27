// npm run addon -- https://adresse-du-site/ : fabrique l'addon Chrome et Firefox dans addon-pret/
// Sans adresse : pour le serveur local, port 8080
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(import.meta.dirname, '..'), SRC = path.join(ROOT, 'addon'), PRET = path.join(ROOT, 'addon-pret');
const donnee = process.argv[2];
const sites = (donnee ? [donnee] : ['http://localhost:8080/', 'http://127.0.0.1:8080/']).map(s => {
	const u = new URL(s);
	if (!/^https?:$/.test(u.protocol)) throw new Error('Adresse en http ou https attendue.');
	return u.origin + u.pathname.replace(/\/*$/, '/');
});
// Les motifs d'accès n'ont pas de port : Firefox les refuse
const origines = [...new Set(sites.map(s => `${new URL(s).protocol}//${new URL(s).hostname}/*`))];
const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;

const TAILLES = [16, 32, 48, 128], icones = Object.fromEntries(TAILLES.map(t => [t, `icones/${t}.png`]));
const manifeste = {
	manifest_version: 3,
	name: 'Majority : rendez-vous',
	short_name: 'Majority',
	version,
	description: 'Prévient quand la salle de vos rendez-vous Majority ouvre, même si le site est fermé.',
	icons: icones,
	action: { default_popup: 'fenetre.html', default_title: 'Rendez-vous Majority', default_icon: icones },
	permissions: ['alarms', 'notifications', 'storage'],
	host_permissions: origines,
};
const NAVIGATEURS = {
	chrome: { ...manifeste, minimum_chrome_version: '120', background: { service_worker: 'fond.js', type: 'module' } },
	firefox: {
		...manifeste, background: { scripts: ['fond.js'], type: 'module' },
		browser_specific_settings: { gecko: { id: 'rendez-vous@majority-html5', strict_min_version: '142.0', data_collection_permissions: { required: ['none'] } } },
	},
};

const lire = f => fs.readFileSync(path.join(SRC, f));
const commun = {
	...Object.fromEntries(['fond.js', 'rappels.js', 'fenetre.html', 'fenetre.css', 'fenetre.js', ...Object.values(icones)].map(f => [f, lire(f)])),
	'dates.js': fs.readFileSync(path.join(ROOT, 'src/js/common/dates.js')),
	...Object.fromEntries(Object.entries({ 'logo.png': 'forum/majority.png', 'coche.png': 'icons/checkOn.png', 'bleu.gif': 'design/buttonblue.gif', 'vert.gif': 'forum/buttongreen_s.gif' })
		.map(([nom, f]) => [nom, fs.readFileSync(path.join(ROOT, 'src/public/img', f))])),
	'site.js': Buffer.from(`// Écrit par tools/addon.mjs\nexport const SITES = ${JSON.stringify(sites)};\nexport const ORIGINES = ${JSON.stringify(origines)};\n`),
};

// Archive zip : ce que demandent les deux boutiques
function zip(fichiers) {
	const corps = [], table = [];
	let position = 0;
	for (const [nom, contenu] of Object.entries(fichiers)) {
		const n = Buffer.from(nom), z = zlib.deflateRawSync(contenu, { level: 9 }), e = Buffer.alloc(26);
		e.writeUInt16LE(20, 0);
		e.writeUInt16LE(0x800, 2);
		e.writeUInt16LE(8, 4);
		e.writeUInt16LE(0x21, 8);    // 1er janvier 1980 : la même archive à chaque fois
		e.writeUInt32LE(zlib.crc32(contenu), 10);
		e.writeUInt32LE(z.length, 14);
		e.writeUInt32LE(contenu.length, 18);
		e.writeUInt16LE(n.length, 22);
		corps.push(Buffer.from('PK\x03\x04', 'latin1'), e, n, z);
		const fin = Buffer.alloc(14);
		fin.writeUInt32LE(position, 10);
		table.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), e, fin, n);
		position += 30 + n.length + z.length;
	}
	const t = Buffer.concat(table), f = Buffer.alloc(22), nb = Object.keys(fichiers).length;
	f.write('PK\x05\x06', 'latin1');
	f.writeUInt16LE(nb, 8);
	f.writeUInt16LE(nb, 10);
	f.writeUInt32LE(t.length, 12);
	f.writeUInt32LE(position, 16);
	return Buffer.concat([...corps, t, f]);
}

for (const [nom, m] of Object.entries(NAVIGATEURS)) {
	const fichiers = { 'manifest.json': Buffer.from(JSON.stringify(m, null, '\t') + '\n'), ...commun };
	for (const [f, contenu] of Object.entries(fichiers)) {
		const ou = path.join(PRET, nom, f);
		fs.mkdirSync(path.dirname(ou), { recursive: true });
		fs.writeFileSync(ou, contenu);
	}
	fs.writeFileSync(path.join(PRET, `majority-${nom}-${version}.zip`), zip(fichiers));
}
console.log(`Addon prêt dans addon-pret/ (chrome et firefox), pour ${sites.join(' et ')}`);
