// Une partie : salle d'attente, questions, votes, éliminations. Tout est en mémoire ; la base garde les résultats.
import { CMD, MSG, SALLE } from '../../src/js/common/Protocole.js';
import { BASE, RULES } from '../config.mjs';
import { db } from '../core/db.mjs';
import { avatarUrl, addStats } from './players.mjs';
import * as moutons from './moutons.mjs';
import { tirer } from './questions.mjs';
import { RIRE_GENERAL, compteurs, depouiller, gagnants, statRire } from './rules.mjs';

const essayer = p => Promise.resolve(p).catch(e => console.error('Majority : partie :', e.stack || e));

export class Partie {
	// rdv : temps qui reste avant l'heure d'un rendez-vous ; null pour une salle ordinaire
	constructor(quandFinie, quandComplete, rdv = null) {
		this.joueurs = new Map();
		this.etat = 'attente';          // attente, depart, question, resultat, finie
		this.quandFinie = quandFinie;
		this.quandComplete = quandComplete;
		this.creee = Date.now();
		this.minuteurs = new Set();
		this.numero = 0;
		this.vues = new Set();
		this.id = null;
		// Un réglage changé dans l'administration compte à partir de la salle suivante
		const { joueurs, joueursMax, joueursRdv, attente, moutons: avecMoutons, question } = RULES;
		this.rdv = rdv;
		// joueurs : de quoi partir ; plus : places de la salle. Sans moutons, un rendez-vous commence avec les joueurs présents
		this.regles = { joueurs: rdv !== null && !avecMoutons ? RULES.gagnants + 1 : joueurs, plus: Math.max(joueurs, rdv === null ? joueursMax : joueursRdv), moutons: avecMoutons, question };
		this.sonne = false;             // l'attente est finie, ou l'heure du rendez-vous est passée
		this.sursis = null;             // assez de joueurs : on attend les derniers arrivants
		this.renfort = false;           // les moutons arrivent
		const ms = rdv ?? attente;
		this.finAttente = rdv !== null || avecMoutons ? this.creee + ms : null;
		this.annonce = [rdv !== null ? SALLE.HEURE : SALLE.JOUEURS, this.finAttente];
		if (this.finAttente) this.apres(ms, () => {
			this.sonne = true;
			this.suivre();
		});
	}

	// ---- Outils

	apres(ms, f) {
		const t = setTimeout(() => {
			this.minuteurs.delete(t);
			(async () => f())().catch(e => {
				// Base en panne : mieux vaut annuler la partie que la laisser figée
				console.error('Majority : partie :', e.stack || e);
				return essayer(this.annuler().catch(() => this.fermer()));
			});
		}, ms);
		this.minuteurs.add(t);
		return t;
	}
	annulerMinuteurs() {
		this.minuteurs.forEach(clearTimeout);
		this.minuteurs.clear();
	}
	get humains() { return [...this.joueurs.values()].filter(j => !j.mouton); }
	get enJeu() { return [...this.joueurs.values()].filter(j => j.vies > 0); }
	envoyer(j, ...msg) {
		const t = JSON.stringify(msg);
		for (const ws of j.lignes) ws.send(t);
	}
	diffuser(...msg) {
		const t = JSON.stringify(msg);
		for (const j of this.humains) for (const ws of j.lignes) ws.send(t);
	}
	compter(j, ...stats) {
		if (!j.mouton) for (const s of stats) j.compte[s] = (j.compte[s] ?? 0) + 1;
	}
	// Écrit les compteurs en attente
	async noter() {
		await Promise.all(this.humains.map(j => {
			const c = j.compte;
			j.compte = {};
			return addStats(j.id, c);
		}));
	}

	// ---- Salle d'attente

	fiche(j) {
		const f = { id: j.id, nom: j.nom, pts: j.pts, vies: this.etat === 'resultat' ? j.avant : j.vies };
		if (j.mouton) f.mouton = true;
		if (j.img) f.img = j.img;
		return f;
	}
	ajouter(j) {
		this.joueurs.set(j.id, { vies: RULES.vies, avant: RULES.vies, rep: null, rires: 0, aRi: false, vu: 0, lignes: new Set(), compte: {}, ...j });
		this.diffuser(MSG.ARRIVEE, this.fiche(this.joueurs.get(j.id)));
		this.suivre(true);
	}
	annoncer(quoi, fin) {
		if (this.annonce[0] === quoi && this.annonce[1] === fin) return;
		this.annonce = [quoi, fin];
		this.diffuser(MSG.ATTENTE, ...this.attendue());
	}
	attendue() {
		const [quoi, fin] = this.annonce;
		return [quoi, fin && Math.max(0, fin - Date.now())];
	}
	// Après chaque arrivée ou départ : partir, patienter, ou appeler les moutons
	suivre(arrivee = false) {
		if (this.etat !== 'attente' || !this.joueurs.size) return;
		const n = this.joueurs.size, { joueurs, plus } = this.regles;
		// Un rendez-vous attend l'heure, même complet : une autre salle s'ouvre alors
		if (this.rdv !== null && !this.sonne) return n >= plus ? this.quandComplete(this) : undefined;
		if (n >= plus || n >= joueurs && this.humains.length < n) return this.preparer();
		if (n >= joueurs) {
			// Assez de vrais joueurs : la salle se remplit encore tant qu'il en arrive, sans attendre indéfiniment
			if (this.sursis && !arrivee) return;
			clearTimeout(this.sursis?.minuteur);
			const debut = this.sursis?.debut ?? Date.now(), fin = Math.min(Date.now() + RULES.patience, debut + RULES.patienceMax);
			this.sursis = { debut, minuteur: this.apres(fin - Date.now(), () => this.preparer()) };
			return this.annoncer(SALLE.DERNIERS, fin);
		}
		clearTimeout(this.sursis?.minuteur);
		this.sursis = null;
		if (this.sonne && this.regles.moutons) this.appelerMoutons();
		else this.annoncer(SALLE.JOUEURS, this.sonne ? null : this.finAttente);
	}
	entrer(joueur) {
		// Un joueur prend la place d'un mouton
		const m = this.joueurs.size >= this.regles.joueurs - 1 && [...this.joueurs.values()].findLast(j => j.mouton);
		if (m) this.partir(m);
		this.ajouter({ id: joueur.id, nom: joueur.pseudo, pts: joueur.victoires, img: joueur.avatar ? avatarUrl(joueur.id, joueur.avatar) : null });
	}
	// Pas assez de vrais joueurs : les moutons arrivent un par un, et la partie commence quand la salle est complète
	appelerMoutons() {
		if (this.renfort) return;
		this.renfort = true;
		const noms = moutons.noms(this.regles.joueurs * 2), fin = Date.now() + (this.rdv === null ? RULES.renfort : RULES.renfortRdv);
		let n = 0;
		const arriver = () => this.ajouter({ id: -1 - n, nom: noms[n++ % noms.length], pts: 0, mouton: true });
		const suivant = () => {
			const manque = this.regles.joueurs - this.joueurs.size, reste = fin - Date.now();
			if (this.etat !== 'attente' || manque <= 0) return this.renfort = false;
			if (reste <= 0) {
				while (this.etat === 'attente' && this.joueurs.size < this.regles.joueurs) arriver();
				return;
			}
			// Une place reste libre pour un joueur jusqu'au bout
			if (manque > 1) arriver();
			this.apres(Math.max(10, Math.min(reste, reste / manque * (0.5 + Math.random()))), suivant);
		};
		this.annoncer(SALLE.MOUTONS, fin);
		suivant();
	}
	partir(j) {
		this.joueurs.delete(j.id);
		if (!this.humains.length) return this.fermer();
		this.diffuser(MSG.DEPART, j.id);
		if (!j.mouton) this.suivre();
	}

	// ---- Connexions

	brancher(j, ws) {
		j.lignes.add(ws);
		clearTimeout(j.absence);
		const attente = this.etat === 'attente';
		// Sait-il déjà ce que la page va lui montrer : le résultat affiché, ou sa défaite ?
		const connu = j.vu >= (this.etat === 'resultat' && j.avant > 0 ? this.numero : j.perdu ?? 0);
		j.vu = Math.max(j.vu, this.etat === 'resultat' ? this.numero : this.numero - 1);
		ws.send(JSON.stringify([MSG.ETAT, [...this.joueurs.values()].map(x => this.fiche(x)), Date.now() - this.creee,
			attente ? 1 : this.etat === 'depart' ? 0 : null, { moi: j.id, places: this.regles.joueurs, attente: attente ? this.attendue() : null, connu }]));
		if (this.etat !== 'question' && this.etat !== 'resultat') return;
		const lot = [[MSG.QUESTION, this.numero, this.tirage.question.question, this.tirage.sources.map(s => s.reponse), Math.max(0, this.limite - Date.now())]];
		for (const x of this.joueurs.values()) {
			if (x.rep != null) lot.push(x === j ? [MSG.VOTE, x.id, x.rep] : [MSG.VOTE, x.id]);
			if (x.aRi) lot.push([MSG.MDR, x.id]);
		}
		if (this.etat === 'resultat') lot.push(this.resultat);
		ws.send(JSON.stringify([MSG.LOT, lot]));
	}
	debrancher(j, ws) {
		j.lignes.delete(ws);
		if (!j.lignes.size) this.surveiller(j);
	}
	surveiller(j) {
		clearTimeout(j.absence);
		if (this.etat === 'attente') j.absence = this.apres(RULES.absence, () => !j.lignes.size && this.etat === 'attente' && this.joueurs.get(j.id) === j && this.partir(j));
	}
	// Tous les joueurs ont cliqué sur « Quitter » : inutile de finir entre moutons. Une page fermée ou rechargée ne compte pas.
	verifierPublic() {
		if (this.id && this.humains.every(j => j.parti)) return this.terminer([]);
	}
	recevoir(j, ws, [type, a, b]) {
		if (type === CMD.PING) ws.send(JSON.stringify([MSG.PONG, a]));
		else if (type === CMD.REPONSE) this.repondre(j, a, b);
		else if (type === CMD.MDR) this.rire(j, a);
		else if (type === CMD.ABANDON && j.vies <= 0 && this.etat !== 'finie') {
			this.envoyer(j, MSG.ALLER, BASE + 'stats?fin');
			this.quitter(j);
		}
	}
	// Un joueur éliminé s'en va : ses résultats sont déjà comptés
	quitter(j) {
		essayer(this.vue(j));
		j.parti = true;
		j.lignes.clear();
		return this.verifierPublic();
	}
	vue(j) {
		return this.id && db.exec('UPDATE participations SET vue = TRUE WHERE partie = $1 AND joueur = $2', this.id, j.id);
	}

	// ---- Questions

	preparer() {
		this.etat = 'depart';
		this.salle = this.joueurs.size;
		this.annulerMinuteurs();
		this.quandComplete(this);
		this.diffuser(MSG.PRET);
		this.apres(RULES.depart, () => this.demarrer());
	}
	async demarrer() {
		const h = this.humains;
		this.id = await db.val('INSERT INTO parties (humains) VALUES ($1) RETURNING id', h.length);
		await db.exec('INSERT INTO participations (partie, joueur) SELECT $1::int, unnest($2::int[])', this.id, h.map(j => j.id));
		await this.poser();
	}
	async poser() {
		this.tirage = await tirer(this.vues);
		if (this.etat === 'finie') return;
		this.vues.add(this.tirage.question.question);
		this.numero++;
		this.etat = 'question';
		this.comptes = [0, 0, 0];
		this.limite = Date.now() + this.regles.question;
		for (const j of this.joueurs.values()) {
			j.rep = null;
			j.aRi = false;
		}
		this.diffuser(MSG.QUESTION, this.numero, this.tirage.question.question, this.tirage.sources.map(s => s.reponse), this.regles.question);
		this.apres(this.regles.question + RULES.sursis, () => this.clore());
		const chances = moutons.penchants(this.tirage);
		this.hilarite = moutons.hilarite();
		const seuls = this.enJeu.every(j => j.mouton);
		this.retardataires = new Map();
		for (const j of this.enJeu) if (j.mouton) {
			const f = () => {
				this.retardataires.delete(j);
				this.voter(j, moutons.choisir(chances, this.comptes));
				if (Math.random() < this.hilarite) this.rireBientot(j, moutons.delaiRire(this.regles.question));
			};
			this.programmer(j, f, moutons.delai(this.regles.question, seuls));
		}
	}
	programmer(j, f, ms) {
		this.retardataires.set(j, { f, quand: Date.now() + ms, minuteur: this.apres(ms, f) });
	}
	// Tous les joueurs ont voté : on n'attend pas les moutons
	presser() {
		for (const [j, { f, quand, minuteur }] of this.retardataires) {
			const ms = moutons.delaiPresse(this.regles.question);
			if (Date.now() + ms >= quand) continue;
			clearTimeout(minuteur);
			this.minuteurs.delete(minuteur);
			this.programmer(j, f, ms);
		}
	}
	rireBientot(j, ms) {
		const { numero } = this;
		if (j.rires < RULES.mdr) this.apres(ms, () => this.rire(j, numero));
	}
	repondre(j, numero, rep) {
		if (j.vies <= 0 || ![0, 1, 2].includes(rep) || !Number.isInteger(numero) || numero < 1 || numero > this.numero) return;
		if (numero !== this.numero || this.etat !== 'question') {
			if (j.rep == null || numero !== this.numero) this.envoyer(j, MSG.TROP_TARD, numero);
			return;
		}
		if (j.rep == null) this.voter(j, rep);
	}
	// Les autres savent qu'il a voté, pas pour quoi
	voter(j, rep) {
		j.rep = rep;
		this.comptes[rep]++;
		const autres = JSON.stringify([MSG.VOTE, j.id]);
		for (const h of this.humains) if (h !== j) for (const ws of h.lignes) ws.send(autres);
		this.envoyer(j, MSG.VOTE, j.id, rep);
		if (!j.mouton && this.enJeu.every(x => x.mouton || x.rep != null)) this.presser();
		if (this.enJeu.every(x => x.rep != null)) {
			const passe = Date.now() - this.limite + this.regles.question, pas = RULES.battement;
			this.apres(Math.ceil((passe + pas / 2) / pas) * pas - passe, () => this.clore());
		}
	}
	rire(j, numero) {
		if (numero !== this.numero || j.aRi || this.etat !== 'question' && this.etat !== 'resultat') return;
		if (j.rires >= RULES.mdr) return this.envoyer(j, MSG.LIMITE_MDR, RULES.mdr);
		j.rires++;
		j.aRi = true;
		this.diffuser(MSG.MDR, j.id);
		if (j.mouton) return;
		const pretes = this.enJeu.filter(x => x.mouton && !x.aRi && x.rires < RULES.mdr);
		for (let n = moutons.contagion(); n > 0 && pretes.length; n--) {
			const [m] = pretes.splice(Math.floor(Math.random() * pretes.length), 1);
			this.apres(300 + Math.random() * RULES.resultat * 0.7, () => this.rire(m, numero));
		}
	}
	async clore() {
		if (this.etat !== 'question') return;
		this.etat = 'resultat';
		this.annulerMinuteurs();
		const enJeu = this.enJeu;
		const votes = Object.fromEntries(enJeu.map(j => [j.id, j.rep]));
		const r = depouiller(votes);
		for (const j of this.joueurs.values()) {
			j.avant = j.vies;
			if (j.vies <= 0) continue;
			this.compter(j, ...compteurs(j.rep, r, enJeu.length, this.salle));
			if (!r.bonnes.includes(j.rep) && !--j.vies) j.perdu = this.numero;
		}
		const gagne = gagnants([...this.joueurs.values()], RULES.gagnants) ?? (this.numero >= RULES.questionsMax ? this.enJeu : null);
		for (const j of enJeu) if (!j.vies && !gagne?.includes(j)) this.compter(j, 'plays');
		this.resultat = [MSG.RESULTAT, r.comptes, r.bonnes, votes];
		this.diffuser(...this.resultat);
		for (const j of this.humains) if (j.lignes.size) j.vu = this.numero;
		// Le résultat aussi fait rire
		for (const j of enJeu) if (j.mouton && !j.aRi && Math.random() < this.hilarite / 2) this.rireBientot(j, RULES.resultat * (0.05 + 0.7 * Math.random()));
		// Les rires sont encore permis pendant l'affichage du résultat
		// Entre moutons, on ne s'attarde pas
		this.apres(RULES.resultat * (this.enJeu.every(j => j.mouton) && !gagne && !enJeu.some(j => !j.mouton) ? 0.6 : 1), async () => {
			await this.compterRires(r.comptes);
			if (gagne) return this.terminer(gagne);
			await this.noter();
			await this.verifierPublic();
			if (this.etat === 'resultat') await this.poser();
		});
	}
	async compterRires(comptes) {
		const rieurs = [...this.joueurs.values()].filter(j => j.aRi);
		for (const j of rieurs) this.compter(j, statRire(rieurs.length));
		// Les moutons seuls ne remplissent pas le bêtisier
		if (rieurs.length >= RIRE_GENERAL && rieurs.some(j => !j.mouton)) await db.exec('INSERT INTO betisier (question, reponses, votes, rires) VALUES ($1, $2, $3, $4)',
			this.tirage.question.question, this.tirage.sources.map(s => s.reponse), comptes, rieurs.length);
	}

	// ---- Fin

	async terminer(gagne) {
		if (this.etat === 'finie') return;
		this.etat = 'finie';
		this.annulerMinuteurs();
		for (const j of gagne) {
			const perdues = RULES.vies - j.vies;
			this.compter(j, 'plays', 'wins', ...perdues === 0 ? ['chelem'] : perdues === 1 ? ['pchelm'] : []);
		}
		await this.noter();
		await db.exec('UPDATE parties SET etat = \'finie\', fin = now(), questions = $2 WHERE id = $1', this.id, this.numero);
		await db.exec('UPDATE participations SET victoire = joueur = ANY($2::int[]), vue = vue OR joueur = ANY($3::int[]) WHERE partie = $1', this.id,
			gagne.filter(j => !j.mouton).map(j => j.id), this.humains.filter(j => j.lignes.size).map(j => j.id));
		this.diffuser(MSG.FIN, gagne.map(j => j.id));
		this.fermer();
	}
	fermer() {
		this.etat = 'finie';
		this.annulerMinuteurs();
		this.quandFinie(this);
	}
	// Arrêt du serveur : la partie ne compte pas
	async annuler() {
		if (this.etat === 'finie') return;
		if (this.id) {
			await db.exec('UPDATE parties SET etat = \'annulee\', fin = now(), questions = $2 WHERE id = $1', this.id, this.numero);
			await db.exec('UPDATE participations SET vue = TRUE WHERE partie = $1 AND joueur = ANY($2::int[])', this.id, this.humains.filter(j => j.lignes.size).map(j => j.id));
		}
		this.diffuser(MSG.INTERROMPUE, true);
		this.fermer();
	}
}
