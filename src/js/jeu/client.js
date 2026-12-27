// Client du jeu : mêmes messages et mêmes textes que le client Flash
import { CMD, MSG, SALLE } from '../common/Protocole.js';
import { $, creer } from '../pages/common.js';
import { bulle } from './bulle.js';
import { melanger } from './melange.js';
import { Moutons } from './moutons.js';
import { basculerSon, jouer, preparerSons, sonActif } from './sons.js';

const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
// À chaque ouverture : images et sons prêts avant d'entrer, et le temps de lire le message
const CHARGEMENT = 1500, IMAGES = ['headforum.jpg', 'timer.gif', 'user.png', 'life.png', 'avatar.gif', 'mouton_avatar.png', 'sound_on.png', 'help.png'];
const charger = () => Promise.all([new Promise(r => setTimeout(r, CHARGEMENT)), Promise.race([
	Promise.all(IMAGES.map(nom => new Promise(r => Object.assign(new Image(), { onload: r, onerror: r, src: 'img/' + nom })))), new Promise(r => setTimeout(r, 5000))])]);
const ESSAIS = [1000, 2000, 4000, 8000, 15000];

export class Jeu {
	constructor(moi) {
		this.moi = moi;
		this.essais = 0;
		this.ri = null;
		$('#mdr').onclick = () => this.rire();
		$('#help').onclick = () => $('#popup').firstChild ? this.popup() : this.popup('Choisissez la réponse que la <b>majorité</b> va choisir : la bonne réponse n\'est presque jamais proposée !<br>'
			+ 'Une mauvaise réponse, ou pas de réponse, et vous perdez une vie.<br>Une question vous fait rire ? Cliquez sur <b>MDR</b> : les plus drôles vont au bêtisier.');
		const son = $('#sound');
		son.className = sonActif() ? '' : 'off';
		son.onclick = () => son.className = basculerSon() ? '' : 'off';
		$('#gameover button').onclick = () => this.envoyer(CMD.ABANDON);
		bulle($('#mdr'), 'Cliquez sur ce bouton quand la question/réponse actuelle vous a bien fait rire, cela vous permettra de participer à la constitution du Grand Bêtisier !', 'MDR !');
		bulle($('#lifes'), 'Le nombre de vies qu\'il vous reste avant de perdre la partie !', 'Vies');
		bulle($('#players'), 'Le nombre de joueurs encore actifs dans cette partie !', 'Joueurs');
		bulle(son, 'Cliquez pour activer ou désactiver le son');
		preparerSons();
		addEventListener('keydown', e => {
			if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
			const t = e.key.toLowerCase();
			const k = 'abc'.indexOf(t) >= 0 ? 'abc'.indexOf(t) : '123'.indexOf(t);
			if (k >= 0) this.repondre(k);
			else if (t === 'm' && !$('#mdr').hidden) this.rire();
			else if (t === 'escape') this.popup();
		});
		setInterval(() => this.horloge(), 250);
		charger().then(() => this.brancher());
	}

	// ---- Connexion

	brancher() {
		this.statut('Connexion au serveur en cours...');
		const u = new URL('ws', location.href);
		u.protocol = u.protocol.replace('http', 'ws');
		const ws = this.ws = new WebSocket(u);
		let attendu = null;
		const ping = setInterval(() => {
			if (attendu != null) return ws.close();
			this.envoyer(CMD.PING, attendu = Math.floor(Math.random() * 65536));
		}, 10000);
		ws.onmessage = e => {
			const m = JSON.parse(e.data);
			if (m[0] === MSG.PONG) attendu = m[1] === attendu ? null : attendu;
			else this.recevoir(m);
		};
		ws.onclose = () => {
			clearInterval(ping);
			if (this.fini) return;
			if (this.joueurs) this.son('connexion');
			this.question = this.joueurs = null;
			const attente = ESSAIS[this.essais++];
			if (attente) return setTimeout(() => this.brancher(), attente);
			document.title = 'Déconnecté !';
			this.statut('Vous avez été déconnecté du jeu, merci de ', creer('a', { href: 'play', textContent: 'vous reconnecter' }), '.');
		};
	}
	envoyer(...m) {
		if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
	}
	son(nom) {
		if (!this.muet) jouer(nom);
	}
	terminer(...texte) {
		this.fini = true;
		this.question = null;
		this.montrer('wait', false);
		this.montrer('gameover', false);
		$('#mdr').hidden = true;
		this.statut(...texte, creer('a', { className: 'button', href: 'stats?fin', textContent: 'Continuer' }));
		document.title = 'Majority !';
	}

	// ---- Messages

	recevoir([type, a, b, c, d]) {
		switch (type) {
			case MSG.ETAT:
				this.essais = 0;
				this.joueurs = new Map(a.map(j => [j.id, { ...j, rep: null }]));
				this.je = this.joueurs.get(d.moi);
				this.debut = Date.now() - b;
				this.attente = c > 0;
				this.places = d.places;
				this.enCours = c == null;
				if (this.attente) this.attendre(...d.attente);
				this.question = this.resultat = null;
				this.rieurs = new Set();
				$('#bar').hidden = false;
				this.montrer('gameover', !this.je.vies);
				this.popup();
				if (c === 0) this.son('depart');
				this.connu = d.connu;
				if (this.je.vies || d.connu) this.son('connexion');
				else {
					this.son('perdu');
					this.popup('Vous avez perdu la partie pendant votre absence !');
				}
				this.lister();
				this.etat();
				break;
			case MSG.ARRIVEE:
				this.son('arrivee');
				this.joueurs.set(a.id, { ...a, rep: null });
				this.lister();
				this.etat();
				break;
			case MSG.DEPART:
				// Un mouton qui cède sa place : on n'entend que l'arrivée du joueur
				if (!this.joueurs.get(a)?.mouton) this.son('sortie');
				this.joueurs.delete(a);
				this.lister();
				this.etat();
				break;
			case MSG.ATTENTE:
				this.attendre(a, b);
				this.etat();
				break;
			case MSG.PRET:
				this.attente = false;
				this.son('depart');
				this.etat();
				break;
			case MSG.LOT:
				this.muet = true;
				a.forEach(m => this.recevoir(m));
				this.muet = false;
				break;
			case MSG.VOTE: {
				const j = this.joueurs.get(a);
				j.rep = b ?? -1;
				if (j === this.je) {
					$('#mdr').hidden = this.ri === this.question.n;
					this.poser();
				}
				this.classer(j);
				this.son('vote');
				break;
			}
			case MSG.QUESTION:
				this.son('question');
				$('#mdr').hidden = true;
				this.rieurs = new Set();
				for (const j of this.joueurs.values()) j.rep = null;
				this.question = { n: a, texte: b, reponses: c, fin: Date.now() + d, ordre: melanger(this.moi.id + a, c.length) };
				this.attente = false;
				this.resultat = null;
				this.etat();
				this.classer();
				break;
			case MSG.RESULTAT:
				this.resultat = { comptes: a, bonnes: b };
				$('#mdr').hidden = this.ri === this.question.n;
				for (const j of this.joueurs.values()) {
					j.rep = c[j.id] ?? null;
					if (!j.vies || b.includes(j.rep)) continue;
					j.vies--;
					if (j === this.je) this.vieperdue();
				}
				if (b.includes(this.je.rep)) this.son('bon');
				this.etat();
				this.classer();
				break;
			case MSG.MDR:
				this.rieurs.add(a);
				if (a === this.moi.id) {
					this.ri = this.question.n;
					$('#mdr').hidden = true;
				} else this.son('mdr');
				this.classer(this.joueurs.get(a));
				break;
			case MSG.TROP_TARD:
				this.popup(`Votre réponse à la question ${+a} n'a pas pu être prise en compte à temps. Essayez de répondre plus rapidement la prochaine fois !`);
				break;
			case MSG.LIMITE_MDR:
				this.popup(`Vous ne pouvez pas utiliser la fonction MDR plus de ${+a} fois par partie, merci de sélectionner uniquement les questions les plus amusantes !`);
				break;
			case MSG.FIN: {
				const l = a.map(id => this.joueurs.get(id));
				const noms = l.flatMap((j, i) => [i ? ', ' : '', this.nom(j)]);
				this.terminer(...l.length ? ['La partie est terminée ! Félicitations ' + (l.length > 1 ? 'aux gagnants ' : 'au gagnant '), ...noms, ' !'] : ['La partie est terminée ! Il n\'y a aucun gagnant.']);
				if (a.includes(this.moi.id)) {
					this.son('victoire');
					this.popup('Félicitations ! Vous avez remporté la partie et gagnez ainsi un point au classement général !');
				}
				break;
			}
			case MSG.INTERROMPUE:
				this.terminer(a ? 'Suite à un incident technique, la partie a été annulée.' : 'La partie s\'est terminée pendant votre absence !');
				break;
			case MSG.ALLER:
				this.fini = true;
				location.href = a;
		}
	}
	vieperdue() {
		const { je, resultat, question } = this;
		let t = je.vies ? 'Vous avez perdu une vie <img src="img/life.png" alt="">' : 'Vous avez perdu la partie !';
		if (je.rep != null) {
			const n = resultat.comptes[je.rep];
			t += `<br>La réponse <b>${'ABC'[question.ordre.indexOf(je.rep)]}</b>, que vous aviez choisie, n'a recueilli ${n === 1 ? 'qu\'<b>un</b> seul vote' : `que <b>${n}</b> votes`}...`;
		}
		if (je.vies === 1) t += '<br>Attention, c\'est votre dernière vie !';
		this.montrer('gameover', !je.vies);
		// Page rechargée pendant un résultat déjà vu
		if (this.muet && this.connu) return;
		this.popup(t);
		this.son('perdu');
	}

	// ---- Actions

	repondre(k) {
		const q = this.question;
		if (!q || this.resultat || !this.je.vies || this.je.rep != null || !(k in q.ordre)) return;
		this.je.rep = q.ordre[k];
		this.envoyer(CMD.REPONSE, q.n, this.je.rep);
		this.poser();
	}
	rire() {
		if (!this.question || this.ri === this.question.n) return;
		this.ri = this.question.n;
		$('#mdr').hidden = true;
		this.envoyer(CMD.MDR, this.question.n);
		this.son('mdr');
	}

	// ---- Affichage

	statut(...contenu) {
		$('#status').replaceChildren(...contenu);
	}
	// Nos textes seulement, jamais ceux des joueurs
	popup(html) {
		if (!html) return $('#popup').replaceChildren();
		const fermer = creer('button', { className: 'button', textContent: 'Continuer' });
		fermer.onclick = () => this.popup();
		$('#popup').replaceChildren(creer('div', { className: 'voile' }), creer('div', { className: 'sitePopup' }, creer('p', { innerHTML: html }), fermer));
		fermer.focus({ preventScroll: true });
	}
	montrer(id, oui) {
		$('#' + id).hidden = !oui;
		if (id !== 'wait' || !!this.moutons === oui) return;
		if (oui) this.moutons = new Moutons($('#sheeps'));
		else {
			this.moutons.arreter();
			this.moutons = null;
		}
	}
	attendre(quoi, reste) {
		this.attend = quoi;
		this.echeance = reste == null ? null : Date.now() + reste;
	}
	etat() {
		$('#players').textContent = [...this.joueurs.values()].filter(j => j.vies > 0).length;
		$('#lifes').textContent = this.je.vies ? this.je.vies - 1 : '';
		$('#lifes').hidden = !this.je.vies;
		this.montrer('wait', this.attente);
		if (this.question) {
			this.poser();
			document.title = 'Question #' + this.question.n;
		} else if (this.attente) {
			const manque = Math.max(1, this.places - this.joueurs.size), presents = pluriel(this.joueurs.size, 'joueur'), temps = creer('span', { className: 'wtime' });
			const joueurs = `Attente de ${pluriel(manque, 'joueur')} avant le démarrage de la partie... `;
			this.statut(...{
				[SALLE.JOUEURS]: () => this.echeance ? [joueurs, creer('p', {}, 'S\'il en manque encore, des moutons (des robots) prendront les places libres dans ', temps)] : [joueurs, 'Temps restant estimé ', temps],
				[SALLE.HEURE]: () => [`${presents} dans la salle ! Le rendez-vous commence dans `, temps],
				[SALLE.DERNIERS]: () => [`${presents} dans la salle, la partie peut commencer ! `, creer('p', {}, 'On laisse entrer les derniers arrivants, départ dans ', temps)],
				[SALLE.MOUTONS]: () => ['Il manque des joueurs : des moutons (des robots) prennent les places libres ! ', creer('p', {}, 'Départ dans ', temps)],
			}[this.attend]());
			document.title = this.attend === SALLE.JOUEURS ? `Encore ${pluriel(manque, 'joueur')}...` : this.attend === SALLE.HEURE ? 'Rendez-vous bientôt !' : 'Départ imminent...';
			this.horloge();
		} else {
			const moutons = [...this.joueurs.values()].filter(j => j.mouton).length;
			this.statut(this.enCours ? 'Attente de la prochaine question...' : `La partie va bientôt démarrer${moutons ? `, avec ${pluriel(moutons, 'mouton')} pour compléter la salle` : ''} !`);
			document.title = 'Partie en Cours !';
		}
	}
	horloge() {
		const q = $('#status .qtime'), w = $('#status .wtime');
		if (q && this.question) q.textContent = Math.max(0, Math.ceil((this.question.fin - Date.now()) / 1000) - 1) + 's';
		if (w) {
			const passe = Date.now() - this.debut;
			const reste = Math.max(1, Math.ceil((this.echeance ? this.echeance - Date.now() : passe * Math.max(0, this.places - this.joueurs.size) / this.joueurs.size) / 1000));
			w.textContent = (reste >= 60 ? Math.floor(reste / 60) + 'm ' : '') + reste % 60 + 's';
		}
	}
	poser() {
		const { question: q, resultat: r, je } = this;
		const interactif = je.vies > 0 && je.rep == null && !r;
		this.statut(creer('div', { className: 'question' + (interactif ? ' interactive' : '') },
			r ? null : creer('span', { className: 'qtime', ariaLive: 'off' }),
			creer('span', { className: 'qid', textContent: 'Question ' + q.n }),
			creer('span', { className: 'title', textContent: q.texte }),
			creer('div', { className: 'answers' }, ...q.ordre.map((rep, k) => {
				const b = creer('button', { className: `a${k}${je.rep === rep ? ' mine' : ''}${r?.bonnes.includes(rep) ? ' good' : ''}`, disabled: !interactif },
					creer('b', { textContent: 'ABC'[k] }),
					creer('span', { className: q.reponses[rep].length > 15 ? 'small' : '', textContent: q.reponses[rep] }),
					r ? creer('span', { className: 'count', textContent: r.comptes[rep] }) : null);
				b.onclick = () => this.repondre(k);
				return b;
			}))));
		this.horloge();
	}
	nom(j) {
		return j.mouton ? creer('span', { className: 'name', textContent: j.nom, title: j.nom + ' (mouton)' })
			: creer('a', { className: 'name', href: 'user?id=' + j.id, target: '_blank', textContent: j.nom, title: j.nom });
	}
	classe(j) {
		let c = (this.rieurs.has(j.id) ? 'mdr ' : '') + (j.mouton ? 'mouton ' : '') + (j === this.je ? 'moi ' : '');
		if (!j.vies) return c + 'ko';
		if (j.rep == null) return c + 'no';
		return c + (this.resultat ? 'a' + this.question.ordre.indexOf(j.rep) : 'unk');
	}
	classer(j) {
		for (const x of j ? [j] : this.joueurs.values()) x.case.className = this.classe(x);
	}
	points(j) {
		const e = creer('span', { className: 'pts', textContent: j.pts });
		bulle(e, 'Points au classement');
		return e;
	}
	lister() {
		$('#game').replaceChildren(creer('ul', { className: 'players' }, ...[...this.joueurs.values()].map(j => j.case = creer('li', { className: this.classe(j) },
			this.nom(j),
			creer('div', { className: 'avatar' }, creer('img', { src: j.mouton ? 'img/mouton_avatar.png' : j.img ?? 'img/avatar.gif', alt: '', width: 30, height: 30 })),
			j.pts > 0 ? this.points(j) : null))));
	}
}
