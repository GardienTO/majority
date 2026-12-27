# Addon « Majority : rendez-vous »

Pour Chrome (et Brave, Edge, Opera) et Firefox sur ordinateur. Il prévient les joueurs inscrits à un rendez-vous, même si le site est fermé. Le navigateur doit être ouvert.

- La salle ouvre (5 minutes avant l'heure) : une notification. Un clic dessus ouvre la page Rendez-vous.
- Un rendez-vous où l'on est inscrit est annulé : une notification.
- Au choix, un rappel en plus : 15 minutes, 1 heure ou 1 jour avant.
- L'icône montre les prochains rendez-vous, et un « ! » quand la salle est ouverte.

Il lit le site toutes les 5 minutes, avec la connexion du joueur. Il n'envoie rien ailleurs et ne lit aucun autre site.

## Fabriquer

```
npm run addon
npm run addon -- https://adresse-du-site/
```

La première ligne est pour le serveur local (port 8080), la seconde pour le site en ligne. Le résultat est dans `addon-pret/` : un dossier et un `.zip` par navigateur.

## Essayer

Le serveur doit être lancé, et relancé s'il date d'avant l'addon.

- **Chrome, Brave, Edge** : ouvrir `chrome://extensions`, activer « Mode développeur », cliquer « Charger l'extension non empaquetée », choisir le dossier `addon-pret/chrome`.
- **Firefox 142 ou plus** : ouvrir `about:debugging#/runtime/this-firefox`, cliquer « Charger un module complémentaire temporaire », choisir `addon-pret/firefox/manifest.json`. Il disparaît quand Firefox se ferme : pour le garder, il faut la signature de Mozilla.

Ensuite, cliquer sur l'icône puis « Essayer une notification ».

## Publier

Il faut d'abord que le site soit en ligne. Changer `version` dans `package.json` à chaque envoi, refaire l'addon avec l'adresse du site, puis envoyer le `.zip` sur le Chrome Web Store (compte développeur payant) et sur addons.mozilla.org (gratuit).
