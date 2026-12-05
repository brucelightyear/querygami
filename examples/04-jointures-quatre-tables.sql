SELECT
    c.nom,
    p.categorie,
    SUM(l.quantite * l.prix) AS total
FROM clients c
JOIN commandes o
    ON o.client_id = c.id
JOIN lignes l
    ON l.commande_id = o.id
JOIN produits p
    ON p.id = l.produit_id
WHERE o.statut = 'PAYEE'
GROUP BY
    c.nom,
    p.categorie
ORDER BY total DESC;
