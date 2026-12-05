SELECT
    c.nom,
    o.id AS commande_id,
    o.montant
FROM clients c
LEFT JOIN commandes o
    ON o.client_id = c.id
WHERE o.statut = 'PAYEE';
