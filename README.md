# Warlike Honor

Jeu de tir à la troisième personne, en 3D low-poly sur le thème de la guerre moderne. Prototype jouable dans le navigateur, sur ordinateur et sur mobile.

![Aperçu des modèles](models/apercu_modeles.png)

## Modes de jeu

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

## Campagne KOMGO II (nouvelle version)

Cinq chapitres indépendants dans la vallée (45 objectifs), avec villages, reconnaissance, sécurisation, ravitaillement, sauvetage, escortes et défense en plusieurs vagues. Les habitants fuient les affrontements et se mettent à l'abri. Ils ne font pas partie des unités ciblables et ne possèdent aucun système de dégâts. Les groupes escortés sont également protégés. En solo, reprise au dernier objectif après défaite ou fermeture (stockage local du navigateur). La mission KOMGO courte d'origine reste disponible, ainsi que sa coopération en ligne.

La coop de la **nouvelle** campagne utilise le même simulateur autoritaire dans `multiplayer-campaign/`. Le Worker Durable Object proposé n'est pas déployé. Après validation et déploiement autorisé, renseigner l'URL WSS dans `campaign-client.js` pour activer le bouton de campagne coop. Cela ne modifie pas les salons de la mission courte.

Tests des règles : `node --test tests/campaign.test.mjs`. Les tests simulent les objectifs et le salon à deux ; ce ne sont ni un playtest complet, ni une mesure de durée sur un joueur réel.

### Prototype 0.8 — campagne : mobilité et escouade
Les 45 objectifs et les cinq chapitres sont conservés, mais la route est resserrée (environ 5,3 km), avec des 4×4 et blindés de transport utilisables à proximité des points de passage. E (ou MONTER/SORTIR sur mobile) fait monter/descendre le joueur ; les quatre équipiers suivent et embarquent. En coop, les quatre équipiers sont répartis entre les deux joueurs et les véhicules sont gérés par le serveur. Le combat reste à pied dans cette version. Les adversaires patrouillent, se déplacent lors de l'engagement et leur animation suit la vitesse réelle simulée. Les civils restent protégés.
