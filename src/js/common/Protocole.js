// Messages du jeu : [numéro, …paramètres], dans l'ordre du client d'origine

export const MSG = {
	ETAT: 0,          // joueurs, attente écoulée (ms), 1 dans la salle d'attente, 0 si elle va démarrer, null si commencée, { moi, places, attente : [SALLE, temps restant], connu : défaite ou résultat déjà vus }
	ARRIVEE: 2,       // joueur
	LOT: 3,           // liste de messages
	VOTE: 4,          // id du joueur (, sa réponse, envoyée à lui seul)
	QUESTION: 5,      // numéro, question, réponses, temps restant (ms)
	RESULTAT: 6,      // votes par réponse, réponses majoritaires, { id: réponse }
	ALLER: 7,         // adresse
	FIN: 9,           // ids des gagnants
	INTERROMPUE: 10,  // vrai si annulée, faux si finie sans le joueur
	TROP_TARD: 11,    // numéro de la question
	MDR: 12,          // id du joueur
	PONG: 13,         // nombre
	LIMITE_MDR: 14,   // rires permis par partie
	// Ajout : un joueur quitte la salle d'attente
	DEPART: 15,       // id du joueur
	// Ajout : la salle est complète, la partie va démarrer
	PRET: 16,
	// Ajout : ce que la salle attend (SALLE), temps restant (ms) ou null
	ATTENTE: 17,
};

// Une salle attend des joueurs, l'heure du rendez-vous, les derniers arrivants, ou ses moutons
export const SALLE = { JOUEURS: 0, HEURE: 1, DERNIERS: 2, MOUTONS: 3 };

export const CMD = {
	REPONSE: 1,       // numéro de la question, réponse
	ABANDON: 2,
	MDR: 3,           // numéro de la question
	PING: 4,          // nombre
};
