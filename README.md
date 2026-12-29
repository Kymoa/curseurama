# Curseurama en ligne

La vitrine de 86 packs de curseurs, à regarder dans un navigateur : **https://kymoa.github.io/curseurama/**

Chaque pack se montre en plein ou en contour, avec quatre flèches, deux mains et ses 17 pointeurs. À la souris,
le curseur du pack ouvert remplace le tien. Au doigt, on fait glisser la vitrine pour changer de pack.
L'adresse de la page garde le pack et les réglages : il suffit de la copier pour partager ce qu'on voit.

| Dossier | Rôle |
|---|---|
| `docs/` | le site, publié tel quel par GitHub Pages : ni dépendance, ni étape de construction |
| `atelier/` | l'outil Rust qui dessine les planches d'images avec le moteur de l'application Windows |
| `construire.ps1` | refait toutes les images et `donnees.js` (il faut l'application et la collection sur le PC) |

## Les images

Par pack et par remplissage : `grand` (flèches et mains en 512), `roles` (32 cases de 256) et `anime` (les deux
pointeurs qui tournent). Le site ne charge que le pack ouvert, puis prépare ses voisins.

## Crédits

- Couleurs d'après les packs de [custom-cursor.com](https://custom-cursor.com/), pour un usage personnel et non
  commercial. Ce site n'a aucun lien avec eux, et ne propose aucun fichier à télécharger.
- Police des titres : [Literata](https://github.com/googlefonts/literata), licence SIL OFL (`docs/literata-licence.txt`).
