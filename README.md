# Majority — portage sans Flash

Portage non officiel de **Majority** (Motion Twin, Muxxu) : une salle de joueurs, une question, trois réponses presque
toujours fausses, et la majorité a toujours raison. Le client Flash est réécrit en JavaScript, avec un serveur Node.js
(Express + PostgreSQL). On y joue avec son compte [Eternaltwin](https://eternaltwin.org/).

Parties en direct, bouton MDR et bêtisier, statistiques, trophées, titres, classement, compteur de moutons, rendez-vous, forum,
avatars et administration.

> **Projet de fan, non officiel et non commercial.** Ce portage n'est ni fait, ni soutenu, ni approuvé par Motion Twin,
> qui reste titulaire de Majority.

## Lancer

Avec Docker :

```sh
docker compose up --build
```

puis ouvrir <http://localhost:8080/>. Un Eternaltwin de test démarre avec le site (<http://localhost:50320/>) : se
connecter avec `alice` / `aaaaaaaaaa`, qui est administratrice, ou `bob` / `bbbbbbbbbb`. Si un port est pris, copier
`.env.example` en `.env` et changer `SITE_PORT` ou `ETERNALTWIN_PORT`.

**Sans rien installer d'autre que Node.js 22.12+** : `npm install`, `npm run build`, puis `npm run solo` (sous Windows,
double-cliquer sur `lancer-serveur.bat`). On entre avec un simple pseudo ; la base, embarquée, est gardée dans `data/`, et le
premier compte créé est administrateur.

**Mise en ligne** : voir [INSTALL.md](INSTALL.md).

**Développement** :

```sh
npm run dev     # serveur lancé depuis server/, relancé à chaque changement
npm run watch   # pages reconstruites à chaque changement
npm test        # tests du jeu, du serveur et des pages construites, sans PostgreSQL ni Docker
npm run addon   # addon Chrome et Firefox des rendez-vous, dans addon-pret/ (voir addon/LISEZMOI.md)
```

## Règles

- La réponse la plus choisie est la bonne ; à égalité, toutes les réponses de tête sont bonnes.
- Une réponse minoritaire, ou pas de réponse, coûte une vie. « 2 vies » s'affichent : la troisième est celle qu'on joue.
- La partie s'arrête quand il reste deux joueurs ou moins. Chaque gagnant prend un point au classement.
- Cinq MDR par joueur et par partie. À partir de cinq rieurs, dont au moins un vrai joueur, la question entre au bêtisier.

## Les moutons

L'original attendait 50 vrais joueurs. Ici, il en faut 20. Au-delà, la salle continue de se remplir jusqu'à 50, et la partie part quand plus personne n'arrive pendant 20 secondes, ou au bout de 2 minutes. S'il manque des joueurs après 10 minutes, des moutons (des robots) complètent la salle jusqu'à 20 ; un joueur qui arrive prend la place de l'un d'eux. Ces nombres se règlent dans l'administration. Ils sont affichés comme tels et ne sont jamais classés. Leurs votes imitent ceux du bêtisier d'origine. `MAJORITY_MOUTONS=false` les retire : la partie attend alors assez de vrais joueurs.

## Forum, avatars et administration

- **Forum** : lisible par tous, écrit par les joueurs. Mise en forme, smileys, dés, citations `@pseudo`, messages non lus. Il peut être relié à une section du forum d'Eternaltwin (voir `INSTALL.md`).
- **Avatar** : « Changer d'avatar » sur sa page. L'image est recadrée en 110 x 110 et montrée en partie, sur le forum et dans la barre du haut.
- **Rendez-vous** : un joueur propose une date, les autres s'inscrivent. Les inscrits peuvent l'ajouter à leur agenda (Google, ou fichier `.ics` pour les autres), qui se charge du rappel : le site n'envoie ni notification ni mail. Un addon facultatif prévient quand la salle ouvre. La salle ouvre 5 minutes avant, à part des parties ordinaires, et les moutons n'arrivent qu'à l'heure dite. Elle attend l'heure et accueille plus de monde qu'une partie ordinaire, jusqu'à 100 joueurs (réglable) ; au-delà, une deuxième salle s'ouvre. Dès que cinq autres joueurs sont inscrits, l'auteur ne peut plus l'annuler, seulement se désinscrire ; un administrateur le peut toujours.
- **Administration** (`/admin`) : tableau de bord, joueurs (points, pseudo, rôle, parole, bannissement), parties en cours et passées, messages du forum, bêtisier, rendez-vous, annonce, fermeture du site, réglages, journal de tout ce qui a été fait.

Les administrateurs sont nommés dans `MAJORITY_ADMINS` (ids Eternaltwin), puis peuvent en nommer d'autres.

## Organisation

| Dossier | Contenu |
|---|---|
| `src/*.html`, `src/js/pages/`, `src/css/` | Les pages du site, construites par Vite dans `public/` |
| `src/js/jeu/` | Le client du jeu : partie, sons, moutons de la salle d'attente |
| `src/js/common/` | Protocole, trophées et dés, partagés avec le serveur |
| `server/` | Le serveur : démarrage (`index.mjs`), réglages (`config.mjs`), schéma PostgreSQL (`schema.sql`) |
| `server/controllers/`, `server/routes/` | Connexion Eternaltwin, API et pages |
| `server/core/` | Base de données, sessions, appels à Eternaltwin |
| `server/game/` | Parties, salles, règles, moutons, tirage des questions, rendez-vous, forum, administration… |
| `server/data/` | 20 916 questions de Studio Quiz, 265 du bêtisier d'origine, et 319 relevées avec leurs trois réponses sur des parties filmées |
| `build/` | Le serveur construit par `npm run build`, lancé par `npm start` ; pas dans le dépôt |
| `addon/` | L'addon Chrome et Firefox des rendez-vous |
| `docker/` | Eternaltwin de test, pour `compose.yaml` |

## Fidélité

Viennent de l'original : textes, images, sons, protocole, ordre des réponses propre à chaque joueur, noms et seuils des trophées et des titres.

Le serveur d'origine n'est pas disponible. Ont été reconstitués ou choisis :

- les durées, mesurées sur des parties filmées par des joueurs entre 2011 et 2014 : compte à rebours de 29 à 0 s, résultat 1,2 s plus tard, affiché 6,2 s ; quand tous ont voté, le résultat tombe à la seconde ronde suivante ;
- l'attente entre la salle pleine et la première question, réglée à 10 s : les vidéos montrent seulement qu'elle dépassait 5 s ;
- le rythme des rires des moutons, calé sur les mêmes vidéos ; celui de leurs votes, volontairement plus vif : 10 s au plus, 1 à 4 s quand tous les joueurs ont voté, et 1,5 à 4 s quand il ne reste que des moutons ; le nombre de rires permis par partie, choisi ;
- le tirage : les questions d'époque connues avec leurs trois réponses passent d'abord (584, chacune au plus une fois par mois), puis des questions tirées avec les proportions relevées sur 493 d'entre elles (`server/game/draws.mjs`) ;
- le détail des statistiques : Grand Chelem sans perdre de vie, Petit Chelem avec une seule vie perdue, seuils des « Unanimité » et des « Seul contre » ;
- le son d'un joueur qui quitte la salle d'attente ;
- la place du mouton de l'attente, sous les joueurs, et son saut, plus facile à déclencher que dans l'original ;
- le vote des autres joueurs, que l'original envoyait à tous, reste secret jusqu'au résultat.

Le logo Twinoid, ajouté au bandeau en 2012, a été effacé de l'image. Le forum reprend l'habillage commun des jeux Muxxu ; ses messages d'époque ne sont pas repris, les jetons non plus.

## Licence

Majority, ses graphismes et ses textes sont l'œuvre de [Motion Twin](https://motion-twin.com/). Le bêtisier d'origine a été
conservé par [Eternaltwin](https://eternaltwin.org/). Les questions viennent de Studio Quiz (Motion Twin et ses joueurs), sous
CC BY-NC-SA 4.0 ; seules celles que Majority utilisait ont été gardées : les 28 000 premières, 90 caractères au plus, réponse de
20 au plus et sans chiffre. Le portage est distribué sous [CC BY-NC-SA 4.0](LICENSE).
