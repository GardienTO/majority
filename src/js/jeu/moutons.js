// Le mini-jeu de l'attente (sheeps.swf) : compter les moutons et les faire sauter
import { BLANC, JAUNE, dessinerNombre } from './chiffres.js';

const L = 870, H = 80, CADENCE = 1000 / 40;
const COURSE = 15, SAUTER = 17, FIN = 35;  // images 1 à 15 : marche (la 16e renvoie aussitôt à la première) ; 17 à 35 : saut
// Où mettre la souris, autour du museau. Le film demandait 30 pixels sur 30, et seulement à l'image 1 de la marche : trop précis
const AVANT = 60, ARRIERE = 10, HAUT = 15;
const M = { l: 140, h: 139, ox: 44, oy: 0 };    // case de mouton.png, dessinée deux fois plus grande
const NUAGE = { l: 127, h: 119, n: 25 }, SAUTE = { l: 335, h: 90, n: 24 };
// Images du film : échelle, hauteur, transparence, halo (flou, force), flou
const SAUT = [
	[0.8369, 12.45, 0.5, [5, 0.797]], [0.8369, 10.95, 1, [5, 0.797]], [0.8779, 8.65, 1, [4.245, 0.879]], [0.9137, 6.6, 1, [3.587, 0.957]],
	[0.9438, 4.85, 1, [3.033, 1.02]], [0.9678, 3.45, 1, [2.591, 1.066]], [0.9855, 2.5, 1, [2.267, 1.098]], [0.9963, 1.9, 1, [2.068, 1.129]],
	[1, 1.55, 1, [2, 1.137]], [1, 0.6, 0.57, [3.295, 0.988], 2.16], [1, -0.05, 0.254, [4.234, 0.879], 3.72], [1, -0.45, 0.066, [4.807, 0.816], 4.68],
];
const SERIE = [
	[1, -19.3, 0.0433], [1.159, -23.75, 0.0403], [1.319, -28.25, 0.0403], [1.479, -32.85, 0.0433], [1.399, -30.6, 0.0403],
	[1.319, -28.4, 0.0403], [1.239, -26.15, 0.0403], [1.159, -23.85, 0.0403], [1.08, -21.7, 0.0403],
];
const hasard = n => Math.floor(Math.random() * n);

const image = src => Object.assign(new Image(), { src });

export class Moutons {
	constructor(canvas) {
		this.canvas = canvas;
		this.images = { mouton: image('img/mouton.png'), nuage: image('img/nuage.png'), saute: image('img/saute.png') };
		this.passes = this.records = this.sauts = 0;
		this.effets = [];
		this.saut = null;
		this.serie = 0;
		this.souris = null;
		this.x = -163;
		this.vitesse = hasard(2) + 1.5;
		this.echelle = (80 + hasard(20)) / 100;
		this.noir = false;
		this.f = 1;
		canvas.onpointermove = canvas.onpointerdown = e => {
			const r = canvas.getBoundingClientRect();
			this.souris = { x: (e.clientX - r.left) * L / r.width, y: (e.clientY - r.top) * H / r.height };
		};
		canvas.onpointerleave = () => this.souris = null;
		const d = this.d = Math.min(3, devicePixelRatio || 1);
		canvas.width = L * d;
		canvas.height = H * d;
		this.c = canvas.getContext('2d');
		this.c.scale(d, d);
		this.avant = performance.now();
		this.boucle = requestAnimationFrame(t => this.suite(t));
	}
	arreter() {
		cancelAnimationFrame(this.boucle);
	}
	suite(t) {
		const n = Math.min(8, Math.floor((t - this.avant) / CADENCE));
		this.avant = n === 8 ? t : this.avant + n * CADENCE;
		for (let i = 0; i < n; i++) this.avancer();
		if (n) this.dessiner();
		this.boucle = requestAnimationFrame(x => this.suite(x));
	}
	avancer() {
		this.x += this.vitesse;
		if (this.x >= 900) {
			this.x = -200;
			this.vitesse = hasard(10) / 10 + 2;
			this.echelle = (60 + hasard(40)) / 100;
			this.noir = hasard(1000) === 0;
			this.passes++;
			this.effets.push({ image: 'nuage', case: NUAGE, x: 821, y: 21, f: 0 });
		}
		const s = this.souris;
		const museau = this.x + (M.l / 2 - M.ox) * this.echelle;
		if (this.f <= COURSE && s && s.x >= museau - ARRIERE && s.x <= museau + AVANT && s.y >= HAUT) this.f = SAUTER;
		else this.f = this.f === COURSE || this.f === FIN ? 1 : this.f + 1;
		if (this.f === 6) this.sauts = 0;
		if (this.f === 24) {
			this.sauts++;
			this.saut = { nombre: this.sauts, x: this.x, f: -1 };
			if (this.sauts >= 10) {
				this.sauts = 0;
				this.records++;
				this.saut = null;
				this.serie = 1;
				this.effets.push({ image: 'saute', case: SAUTE, x: Math.min(this.x, L - 84), y: 40, f: 0 });
			}
		}
		for (const e of this.effets) e.f++;
		this.effets = this.effets.filter(e => e.f < e.case.n);
		if (this.saut && ++this.saut.f >= SAUT.length) this.saut = null;
		if (this.serie) this.serie = (this.serie + 1) % SERIE.length;
	}
	dessiner() {
		const c = this.c;
		c.fillStyle = '#ebebeb';
		c.fillRect(0, 0, L, H);
		const g = c.createLinearGradient(0, 53.5, 0, 76);
		g.addColorStop(0, '#fff');
		g.addColorStop(1, '#ebebeb');
		c.fillStyle = g;
		c.fillRect(0, 53.5, L, H - 53.5);
		const l = M.l / 2 * this.echelle, h = M.h / 2 * this.echelle;
		// Les pieds restent au sol quelle que soit la taille
		if (this.images.mouton.complete && this.images.mouton.naturalWidth) c.drawImage(this.images.mouton, (this.f - 1) * M.l, this.noir ? M.h : 0, M.l, M.h, this.x - M.ox * this.echelle, 61 - 60.5 * this.echelle, l, h);
		dessinerNombre(c, this.d, this.passes, BLANC, { x: 821.7, y: -4.3, haut: 2, taille: 28, angle: 0.0388, lueur: [5, 0.797] });
		if (this.saut) {
			const [echelle, y, alpha, lueur, flou] = SAUT[this.saut.f];
			dessinerNombre(c, this.d, this.saut.nombre, JAUNE, { x: this.saut.x, y: 21.05 + y, haut: -15.4, taille: 24, echelle, angle: -Math.PI / 36, lueur, flou, alpha });
		}
		if (this.records) {
			const [echelle, y, angle] = SERIE[this.serie];
			dessinerNombre(c, this.d, this.records, JAUNE, { x: 820.9, y: 42.3 + y, haut: 2.5, taille: 23, echelle, angle: -angle, lueur: [2, 1.137] });
		}
		for (const e of this.effets) {
			const i = this.images[e.image];
			if (i.complete && i.naturalWidth) c.drawImage(i, e.f * e.case.l, 0, e.case.l, e.case.h, e.x - e.case.l / 4, e.y - e.case.h / 4, e.case.l / 2, e.case.h / 2);
		}
	}
}
