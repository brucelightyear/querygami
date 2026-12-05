SELECT id, nom, 'CLIENT' AS type_tiers
FROM clients
WHERE actif = TRUE
UNION ALL
SELECT id, raison_sociale, 'FOURNISSEUR' AS type_tiers
FROM fournisseurs
WHERE pays = 'FR'
ORDER BY nom;
