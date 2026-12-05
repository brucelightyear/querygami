# Grammaire visuelle de la matrice

> 🇬🇧 [English version](../en/visual-grammar.md)

L'interface existe en français et en anglais (sélecteur dans la barre supérieure). Les libellés ci-dessous sont ceux de l'interface française ; la [version anglaise](../en/visual-grammar.md#column-headers) donne la correspondance.

| Élément | Représentation | Pictogramme | Couleur |
| --- | --- | --- | --- |
| Source (table, VALUES) | Une cellule en colonne 0 ; nom, alias, attributs utilisés (mode détaillé) | ▤ | gris |
| Référence | Cellule hachurée en colonne 0 désignant un résultat déjà dessiné (CTE réutilisée), reliée par un connecteur en tirets | ↗ | gris |
| Portée (CTE, table dérivée) | Cellule hachurée « CTE nom » ou « AS alias » ; le sous-plan est encadré en tirets et étiqueté | ⌗ | gris |
| Transformation unaire | Même hauteur que son entrée : WHERE, HAVING, QUALIFY, GROUP BY, fenêtrage, SELECT, DISTINCT, ORDER BY, LIMIT | σ Σ ω π δ ↓ # | bleu, orange, violet, ardoise |
| Convergence | Cellule fusionnée verticalement sur exactement les lignes des ensembles participants : jointures, opérations ensemblistes, sous-requêtes de prédicat | ⋈ ∪ | vert, turquoise |
| Jointure externe | Côté préservé indiqué en texte : « ◧ préserve … » (gauche), « ◨ » (droite), « ◼ » (les deux) | ⋈ | vert |
| Expression conditionnelle | Attribut calculé par CASE ou IF marqué « ◇ » | ◇ | jaune |
| Transit | Cellule neutre traversée d'un trait en tirets : l'ensemble attend sa transformation suivante ; aucune opération SQL | — | neutre |
| Résultat | Dernière colonne : attributs de sortie, cliquables pour suivre leur provenance | ▶ | violet foncé |
| Non pris en charge | Cellule rouge ; le reste de la requête est conservé | ⚠ | rouge |

## Lecture

- La progression horizontale suit le **plan logique**, pas l'ordre d'exécution du moteur.
- Pour une convergence, l'entrée gauche est toujours en haut. Le rôle d'une entrée de prédicat est affiché à côté du titre de la cellule : semi, anti ou scalaire.
- Les en-têtes de colonnes nomment la nature des opérations lorsqu'elle est homogène, par exemple « Jointure 2 » ou « Filtrage », et « Étape n » sinon.
- La couleur n'est jamais le seul indice : chaque cellule affiche un pictogramme et le nom de son opérateur.

## Mise en évidence

| Situation | Style |
| --- | --- |
| Cellule sélectionnée | contour plein bleu |
| Dépendances amont | contour plein atténué |
| Dépendances aval | contour en tirets |
| Clause sous le curseur de l'éditeur | contour jaune |
| Provenance : valeur | violet, étiquette « valeur » |
| Provenance : sélection des lignes | bleu en tirets, étiquette « lignes » |
| Provenance : contexte | orange en pointillés, étiquette « contexte » |
