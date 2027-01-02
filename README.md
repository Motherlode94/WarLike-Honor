# Warlike Honor

Jeu de tir à la troisième personne, en 3D low-poly sur le thème de la guerre moderne. Prototype jouable dans le navigateur, sur ordinateur et sur mobile.

![Aperçu des modèles](models/apercu_modeles.png)

## Modes de jeu

- **Multijoueur (bêta)** : salon privé de 2 à 10 joueurs, deux équipes équilibrées (jusqu’à 5 contre 5), manche d’élimination de six minutes.
- **Duel en ligne** : salon privé de 2 joueurs (mode existant).
- **Survie** : seul contre des vagues d'ennemis de plus en plus nombreuses.
- **Ligne de front** : cinq secteurs (A à E) à capturer avec une escouade de quatre soldats et des renforts alliés. Victoire en tenant les cinq secteurs ou en épuisant les renforts ennemis.

## Commandes

| Action | Ordinateur | Mobile |
|---|---|---|
| Se déplacer | ZQSD / WASD | Pouce gauche |
| Viser | Souris | Pouce droit (glisser) |
| Tirer | Clic gauche | Bouton FEU |
| Viser à l'épaule / lunette | Clic droit | VISER |
| Changer d'arme | 1 à 5, molette | Bouton d'arme |
| Recharger | R | RECH. |
| Grenade | G | GREN. |
| Courir | Maj | Pousser le stick à fond vers l'avant |
| Sauter | Espace | SAUT |
| S'accroupir | C | ACCR. |
| Ordres d'escouade | T suivre, Y tenir, U assaut | SUIVRE, TENIR, ASSAUT |
| Monter / sortir d'un véhicule | E | MONTER / SORTIR |
| Pause | Échap | II |

Armes : fusil d'assaut, pistolet-mitrailleur, fusil de précision (lunette), lance-roquettes (anti-blindés), pistolet.

Le menu principal donne accès au choix du mode et de la difficulté, aux commandes et aux options (sensibilité, volumes des effets et de la musique, voix radio, axe vertical, qualité graphique).

## Carte, IA et ravitaillement

- Carte de 480 m avec relief, routes, bosquets, villages (une maison sur deux est ouverte), héliports et piste d'aviation.
- Les soldats de l'IA se mettent à couvert quand ils sont touchés, contournent par les flancs, se replient blessés, tirent des roquettes sur les blindés et peuvent s'emparer d'un 4x4 ou d'un char vide.
- Chaque camp a aussi un char, un 4x4 armé, un hélicoptère et un avion pilotés par l'IA.
- Caisses de ravitaillement (munitions et soins) aux secteurs tenus ; les ennemis abattus laissent parfois une trousse de soins ou des munitions.
- Les épaves de véhicules sont remplacées à leur emplacement après 45 secondes.
- Son entièrement synthétisé : tirs, explosions, pas, moteurs, rotors, musique, et voix radio quand le navigateur le permet.

## Véhicules et appareils

Les 4x4, les chars, les hélicoptères (sur les héliports) et les avions (sur la piste à l'est de la carte) sont pilotables.

| Engin | Conduite | Armes |
|---|---|---|
| 4x4 | Z S accélérer et reculer, Q D tourner | Clic : mitrailleuse |
| Char | Z S avancer et reculer, Q D pivoter | Clic ou G : obus |
| Hélicoptère | Espace monter, C descendre, ZQSD se déplacer, la souris oriente | Clic : mitrailleuse, G : roquette |
| Avion | Z S gaz, la souris dirige le nez | Clic : mitrailleuse, G : bombe |

Dans le 4x4 et le char, le joueur reste visible à la tourelle. L'escouade monte à bord du 4x4 et de l'hélicoptère quand elle suit le joueur. Chaque engin a un blindage et peut être détruit.

Les deux camps ont aussi leurs propres engins conduits par l'IA : char, 4x4 armé et hélicoptère en Ligne de front, et renforts motorisés ennemis à partir de la vague 3 en Survie.

On ne peut sortir qu'à l'arrêt et au sol. Sur mobile, le stick conduit et des boutons ▲ ▼ règlent l'altitude de l'hélicoptère.

## Jouer

En ligne : https://warlike-honor.pages.dev/

Le site est servi par Cloudflare Pages depuis la racine de ce dépôt (branche `main`, sans commande de build) : chaque push sur `main` le met à jour.

En local, le jeu charge `models.json`, il lui faut donc un serveur web (l'ouvrir en `file://` ne suffit pas) :

```bash
python3 -m http.server 8000
# puis ouvrir http://localhost:8000
```

La page charge three.js r128 depuis cdnjs.

## Contenu du dépôt

- `index.html`, `game.js`, `models.json` : le jeu web (page et menus, logique, géométrie des modèles).
- `models/` : les 19 modèles au format GLB (mètres, Y vers le haut, avant = +Z), la texture-palette partagée et la planche d'aperçu.
- `tools/` : scripts Python qui génèrent les modèles.

## Régénérer les modèles

```bash
pip install trimesh scipy pillow numpy
cd tools
python3 build_models.py      # écrit models/*.glb
python3 export_web.py        # écrit models.json
python3 render_previews.py   # écrit models/apercu_modeles.png
```

## État

Prototype. Les modèles sont provisoires (formes simples construites par code) et destinés à être remplacés par des modèles plus détaillés. Les personnages n'ont pas de squelette : l'animation de marche est faite par code dans le jeu.

## Multijoueur (bêta 2–10)

Créez un salon dans **Jouer → Multijoueur**, partagez le code à huit caractères, puis chaque joueur clique sur **Je suis prêt**. L'hôte lance la manche lorsque tout le monde est prêt. L'effectif peut varier de 2 à 10 (5 contre 5 au maximum). Les points verts/rouges du radar indiquent alliés/adversaires. Un joueur éliminé attend la fin de la manche; une déconnexion ne termine pas automatiquement la partie tant que les deux équipes ont des survivants.

Le mode multijoueur de cette version utilise le fusil d'assaut. Le serveur fixe les équipes, la capacité, les dégâts, les munitions, la cadence et le résultat. Il contrôle les limites de déplacement, la portée et l'orientation; la collision exacte du tir est encore déterminée par le client (bêta privée, pas d'anti-triche compétitif). L'IA, les véhicules et les grenades restent en solo uniquement. Les salons sont éphémères, sans compte ni historique; pas de reconnexion en cours de manche.

### Mise en service indépendante du duel

Le Worker Cloudflare `warlike-honor-multi` possède un Durable Object par code. Le duel existant utilise son propre Worker et n'est pas modifié.

Avant d'activer le menu sur le site en production, déployer ce nouveau Worker dans le compte Cloudflare WarLike, puis confirmer que `https://warlike-honor-multi.warlikeofficiel.workers.dev/health` renvoie `protocol: 1` et `maxPlayers: 10`. Le Worker accepte exclusivement l'origine du site Honor. La configuration et le code se trouvent dans `multiplayer/`. Avec Wrangler authentifié :

```bash
cd multiplayer
npx wrangler deploy --config wrangler.jsonc
```

Ne pas déployer le frontend avant la validation du Worker. Commande de recette locale de la logique du salon :

```bash
node --test tests/multiplayer.test.mjs
```

Les tests couvrent les 10 places, le refus du 11e, la préparation, le lancement réservé à l'hôte, l'équilibre, la réplication, le rechargement, les déconnexions, le résultat et les délais. Une recette navigateur WebGL et un test sur Cloudflare restent nécessaires avant mise en production.
