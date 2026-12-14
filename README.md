# Éco-Gestes Numériques — Synthèse de classe mobile-first

Application web légère, gratuite, sans serveur et **à fichier HTML unique (`index.html`)**, hébergeable sur **GitHub Pages**. Elle transforme le tableur `.ods` d’une classe (complété par groupes de 2 élèves sur **Nuage**) en une mini-application mobile consultable en **lecture seule** via un lien ou un QR code — sans limite du nombre de classes publiées.

---

## Structure du projet (un seul fichier HTML)

```text
ecogestes-numeriques/
├── index.html          # Application complète : Vue Élève + Mode Prof intégré
├── README.md
├── css/style.css       # Design Émeraude & Sauge (sobre, mobile-first)
├── js/
│   ├── ods-parser.js   # Lecteur .ods pur JavaScript (zéro dépendance externe)
│   ├── data-model.js   # Normalisation des 3 onglets et multi-auteurs
│   ├── media.js        # Conversion automatique des liens Nuage (/preview) + icônes de secours
│   ├── qrcode.js       # Générateur QR code autonome (SVG, PNG, projection tableau)
│   ├── app.js          # Vue Élève (4 écrans centrés sur 1 thème) + bascule Mode Prof
│   └── prof.js         # Mode Prof (import .ods, audit images, publication GitHub 1 clic, QR code)
└── classes/
    ├── classes.json    # Liste des classes publiées (mise à jour auto en 1 clic)
    └── 4eme2.ods       # Fichier tableur .ods de la classe
```

---

## 1. Comment accéder au Mode Prof (invisible pour les élèves)

Par sécurité, **aucun lien ni bouton vers le Mode Prof n’apparaît dans la vue élève**.

Pour ouvrir le Mode Prof (toujours dans le même unique fichier `index.html`), ajoute simplement **`?mode=prof`** à l’adresse de ton site et garde ce lien dans tes favoris :
- `https://<ton-pseudo>.github.io/<ton-depot>/?mode=prof`

---

## 2. Publier une nouvelle classe (en 3 étapes)

1. Les élèves de la classe complètent leur ligne (par groupe de 2) dans le fichier `.ods` partagé sur **Nuage**.
2. Une fois la séance terminée, tu télécharges le `.ods` depuis Nuage, tu ouvres le **Mode Prof** de ton site et tu **glisses-déposes le `.ods`**.
3. Tu vérifies le tableau de contrôle (images, complétude, auteurs) + l’**Aperçu mobile Élève**, puis :
   - **En 1 clic depuis l’interface web** : clique sur **« Publier `classes/4emeX.ods` sur GitHub »** (le fichier `.ods` et `classes/classes.json` sont mis à jour automatiquement),
   - *(ou en mode manuel si tu préfères ne pas utiliser de jeton : dépose le `.ods` dans `classes/` sur github.com)*.
4. Le **QR Code** et le lien de la classe (`?classe=4emeX`) sont immédiatement prêts à **projeter au tableau** ou à **télécharger en PNG/SVG**.

---

## 3. Configurer la publication en 1 clic (une seule fois)

Dans le **Mode Prof**, déroule **« Configurer la connexion GitHub »** et renseigne :
- Ton **pseudo GitHub** et le **nom du dépôt**,
- Un **Fine-grained Personal Access Token** créé sur GitHub (*Settings → Developer settings → Personal access tokens → Fine-grained tokens*) :
  - **Repository access** : *Only select repositories* → choisis uniquement ton dépôt `ecogestes-numeriques`.
  - **Permissions → Repository permissions → Contents** : **Read and write**.

Le jeton est enregistré uniquement dans ton navigateur (jamais dans le code). Sur un ordinateur partagé du collège, clique sur **« Effacer le jeton »** en fin de séance.
