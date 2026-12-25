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
| Recharger | R | RECH. |
| Grenade | G | GREN. |
| Courir | Maj | Pousser le stick à fond vers l'avant |
| Ordres d'escouade | 1 suivre, 2 tenir, 3 assaut | SUIVRE, TENIR, ASSAUT |
| Pause | Échap | II |

Le menu principal donne accès au choix du mode et de la difficulté, aux commandes et aux options (sensibilité, volume, axe vertical, qualité graphique).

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
- `models/` : les 17 modèles au format GLB (mètres, Y vers le haut, avant = +Z), la texture-palette partagée et la planche d'aperçu.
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
