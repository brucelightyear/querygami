SELECT
    o.client_id,
    COUNT(*) AS nb_commandes,
    AVG(o.montant) AS panier_moyen
FROM commandes o
WHERE o.date_commande >= DATE '2026-01-01'
GROUP BY o.client_id
HAVING COUNT(*) >= 5
ORDER BY nb_commandes DESC
LIMIT 20 OFFSET 0;
