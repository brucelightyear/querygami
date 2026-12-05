SELECT
    c.nom,
    o.date_commande,
    o.montant
FROM clients c
JOIN commandes o
    ON o.client_id = c.id;
