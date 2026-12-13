# Tom & Léa — Calcul Mental Chrono (version PWA web)

PWA autonome qui rejoue, dans un navigateur, le jeu de la version Android :
opérations (addition, soustraction, multiplication par tables cochées,
mélange), difficultés, questions à trou, séries de 5/10/20, chrono global,
clavier numérique intégré, erreurs avec indice après 2 essais, étoiles,
confettis, records, badges, profils enfants et espace parents (statistiques
par table).

## Isolation — important

Ce dossier (`CalculMentalTomLea-Web`) est **totalement séparé** du projet
Android `CalculMentalTomLea` :

- aucun fichier partagé, aucune dépendance de build commune ;
- la version Android reste la **référence** et continue d’évoluer seule ;
- cette version web est un **snapshot figé** : elle ne sera mise à jour
  qu’**sur demande explicite**, jamais synchronisée automatiquement.

Les données de jeu (profils, records, badges) sont stockées uniquement dans
le `localStorage` du navigateur, séparément des données Android.

## Lancer en local

```powershell
python -m http.server 8000
```

Puis ouvrir http://localhost:8000

Le service worker (cache hors ligne) ne s’active qu’en `https://` ou sur
`localhost`.

## Installer sur iPhone

1. Héberger ce dossier en HTTPS (ou rester en local sur le même réseau Wi-Fi
   pour un test ponctuel).
2. Sur l’iPhone, ouvrir la page dans **Safari**.
3. Partager → **« Sur l’écran d’accueil »** : l’application se lance alors en
   plein écran, sans barre Safari, comme une app installée.

Limites iOS connues : pas de vibration dans Safari, sons uniquement après la
première interaction tactile, pas de badge App Store (c’est une PWA, pas une
application native signée).

## Tests

```powershell
npm test
```

Tests unitaires de la logique pure (`tests/logic.test.js`) : génération,
soustractions positives, tables cochées, questions à trou, étoiles, indices.
