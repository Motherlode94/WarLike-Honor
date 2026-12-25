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

## Lancer le jeu

Le jeu charge `models.json`, il lui faut donc un serveur web (l'ouvrir en `file://` ne suffit pas) :

```bash
cd docs
python3 -m http.server 8000
# puis ouvrir http://localhost:8000
```

Le dossier `docs/` peut aussi être servi tel quel par GitHub Pages (Settings > Pages > branche `main`, dossier `/docs`). La page charge three.js r128 depuis cdnjs.

## Contenu du dépôt

- `docs/` : le jeu web. `index.html` (page et interface), `game.js` (logique), `models.json` (géométrie des modèles).
- `models/` : les 17 modèles au format GLB (mètres, Y vers le haut, avant = +Z), la texture-palette partagée et la planche d'aperçu.
- `tools/` : scripts Python qui génèrent les modèles.

## Régénérer les modèles

```bash
pip install trimesh scipy pillow numpy
cd tools
python3 build_models.py      # écrit models/*.glb
python3 export_web.py        # écrit docs/models.json
python3 render_previews.py   # écrit models/apercu_modeles.png
```

## État

Prototype. Les modèles sont provisoires (formes simples construites par code) et destinés à être remplacés par des modèles plus détaillés. Les personnages n'ont pas de squelette : l'animation de marche est faite par code dans le jeu.
