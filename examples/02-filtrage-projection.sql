SELECT
    p.reference,
    p.libelle,
    p.prix * 1.2 AS prix_ttc
FROM produits p
WHERE p.actif = TRUE
  AND p.prix > 100;
