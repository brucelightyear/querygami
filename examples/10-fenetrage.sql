SELECT
    o.client_id,
    o.date_commande,
    o.montant,
    ROW_NUMBER() OVER (PARTITION BY o.client_id ORDER BY o.date_commande) AS rang,
    SUM(o.montant) OVER (PARTITION BY o.client_id ORDER BY o.date_commande) AS cumul
FROM commandes o
WHERE o.statut = 'PAYEE';
