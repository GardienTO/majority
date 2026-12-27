// Sons d'origine : le synthétiseur sfxr du client et ses réglages, calculés à la première écoute
const SONS = {
	vote: '2,,0.058,0.478,0.215,0.33,,,,,,,,,,,,,1,,,,,0.5',
	mdr: '2,,0.308,0.386,0.416,0.53,,-0.201,,,,,,,,0.672,0.006,-0.153,1,,,,,0.5',
	perdu: '0,,0.135,,0.489,0.408,,0.051,,,,,,0.585,,,,,1,,,,,0.5',
	depart: '2,,0.332,,0.82,0.23,,0.152,,0.98,0.27,,,0.191,,,,,1,,,,,0.5',
	arrivee: '2,,0.011,,0.426,0.3,,0.15,,0.255,0.16,,,0.491,,,,,1,,,,,0.5',
	// Ajout : l'arrivée à l'envers, pour un joueur qui quitte la salle d'attente (l'original n'avait pas de son)
	sortie: '2,,0.011,,0.426,0.408,,-0.15,,0.255,0.16,,,0.491,,,,,1,,,,,0.5',
	question: '0,,0.039,0.425,0.286,0.724,,,,,,0.524,0.526,,,,,,1,,,,,0.5',
	bon: '0,,0.028,0.523,0.492,0.624,,,,,,0.215,0.522,,,,,,1,,,,,0.5',
	victoire: '0,,0.496,0.543,0.484,0.52,0.14,-0.015,-0.024,0.357,0.101,0.21,0.53,0.07,0.046,0.07,-0.082,-0.036,1,0.007,,0.005,-0.019,0.5',
	connexion: '2,0.007,0.434,0.479,0.084,0.36,,,-0.027,0.142,0.675,-0.832,0.451,0.414,-0.767,0.298,0.066,0.139,0.672,-0.005,0.961,0.859,,0.5',
};

export function synthese(reglage) {
	const [onde, attaque, tenue, punch, chute, freq, freqMin, glisse, dGlisse, vibrato, vibratoVitesse, saut, sautVitesse, carre, dCarre, repete,
		phaser, dPhaser, passeBas, dPasseBas, resonance, , , volume] = reglage.split(',').map(Number);
	let periode, periodeMax, pente, dPente, rapport, dRapport, sautFacteur, sautTemps, sautLimite;
	const relancer = () => {
		periode = 100 / (freq * freq + 0.001);
		periodeMax = 100 / (freqMin * freqMin + 0.001);
		pente = 1 - glisse ** 3 * 0.01;
		dPente = -(dGlisse ** 3) * 0.000001;
		rapport = 0.5 - carre * 0.5;
		dRapport = -dCarre * 0.00005;
		sautFacteur = saut > 0 ? 1 - saut * saut * 0.9 : 1 + saut * saut * 10;
		sautTemps = 0;
		sautLimite = sautVitesse === 1 ? 0 : (1 - sautVitesse) ** 2 * 20000 + 32;
	};
	relancer();
	let coupe = passeBas ** 3 * 0.1;
	const dCoupe = 1 + dPasseBas * 0.0001, amorti = Math.min(0.8, 5 / (1 + resonance * resonance * 20) * (0.01 + coupe));
	const durees = [attaque, tenue, chute].map(v => v * v * 100000);
	const repeteLimite = repete ? Math.trunc((1 - repete) ** 2 * 20000) + 32 : 0;
	const tampon = new Float32Array(1024), sortie = [];
	let phase = 0, bas = 0, dBas = 0, haut = 0, vibre = 0, etape = 0, temps = 0, repeteTemps = 0, pos = 0;
	let retard = phaser < 0 ? -phaser * phaser * 1020 : phaser * phaser * 1020;
	for (;;) {
		if (repeteLimite && ++repeteTemps >= repeteLimite) {
			repeteTemps = 0;
			relancer();
		}
		if (sautLimite && ++sautTemps >= sautLimite) {
			sautLimite = 0;
			periode *= sautFacteur;
		}
		pente += dPente;
		periode *= pente;
		if (periode > periodeMax) {
			periode = periodeMax;
			if (freqMin > 0) break;
		}
		let p = periode;
		if (vibrato > 0) p *= 1 + Math.sin(vibre += vibratoVitesse ** 2 * 0.01) * vibrato * 0.5;
		p = Math.max(8, Math.trunc(p));
		rapport = Math.min(0.5, Math.max(0, rapport + dRapport));
		if (++temps > durees[etape]) {
			temps = 0;
			if (++etape === 3) break;
		}
		const env = etape === 0 ? temps / durees[0] : etape === 1 ? 1 + (1 - temps / durees[1]) * 2 * punch : 1 - temps / (durees[2] || 1);
		retard += dPhaser * dPhaser;
		const r = Math.min(1023, Math.abs(Math.trunc(retard)));
		let somme = 0;
		for (let i = 0; i < 8; i++) {
			if (++phase >= p) phase %= p;
			const x = phase / p;
			let e = onde === 0 ? x < rapport ? 0.5 : -0.5 : Math.sin(x * Math.PI * 2);
			const avant = bas;
			coupe = Math.min(0.1, Math.max(0, coupe * dCoupe));
			if (passeBas !== 1) {
				dBas += (e - bas) * coupe * 4;
				dBas -= dBas * amorti;
			} else {
				bas = e;
				dBas = 0;
			}
			bas += dBas;
			haut += bas - avant;
			haut -= haut * coupe;
			e = haut;
			tampon[pos & 1023] = e;
			e += tampon[pos - r + 1024 & 1023];
			pos = pos + 1 & 1023;
			somme += e;
		}
		sortie.push(Math.min(1, Math.max(-1, volume * volume * env * somme / 8)));
	}
	return Float32Array.from(sortie);
}

let contexte = null;
const tampons = {};
function tampon(nom) {
	if (!tampons[nom]) {
		const s = synthese(SONS[nom]);
		tampons[nom] = contexte.createBuffer(1, s.length, 44100);
		tampons[nom].copyToChannel(s, 0);
	}
	return tampons[nom];
}
// Tout est calculé d'avance, un son à la fois : le premier part ainsi sans retard
export function preparerSons() {
	if (typeof AudioContext === 'undefined') return;
	contexte ??= new AudioContext({ latencyHint: 'interactive' });
	const reste = Object.keys(SONS);
	const suivant = () => {
		tampon(reste.shift());
		if (reste.length) setTimeout(suivant);
	};
	suivant();
}
let actif = true;
try {
	actif = localStorage.getItem('majority-son') !== 'non';
} catch { }

// Les navigateurs n'autorisent le son qu'après un geste
for (const g of ['pointerdown', 'keydown']) globalThis.addEventListener?.(g, () => actif && contexte?.resume(), { passive: true });

export const sonActif = () => actif;
export function basculerSon() {
	actif = !actif;
	try {
		localStorage.setItem('majority-son', actif ? 'oui' : 'non');
	} catch { }
	return actif;
}
export function jouer(nom) {
	if (!actif || typeof AudioContext === 'undefined') return;
	contexte ??= new AudioContext({ latencyHint: 'interactive' });
	const lancer = () => {
		const source = contexte.createBufferSource();
		source.buffer = tampon(nom);
		source.connect(contexte.destination);
		source.start();
	};
	if (contexte.state === 'running') return lancer();
	// Le contexte met un instant à démarrer ; s'il attend un geste du joueur, le son est perdu plutôt que joué en retard
	const demande = performance.now();
	contexte.resume().then(() => performance.now() - demande < 400 && lancer(), () => { });
}
export const NOMS_SONS = Object.keys(SONS);
export const reglageSon = nom => SONS[nom];
