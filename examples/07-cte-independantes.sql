WITH ventes_client AS (
    SELECT o.client_id, SUM(o.montant) AS total_achats
    FROM commandes o
    WHERE o.statut = 'PAYEE'
    GROUP BY o.client_id
),
retours_client AS (
    SELECT r.client_id, COUNT(*) AS nb_retours
    FROM retours r
    GROUP BY r.client_id
)
SELECT
    c.nom,
    v.total_achats,
    COALESCE(rc.nb_retours, 0) AS nb_retours
FROM clients c
JOIN ventes_client v
    ON v.client_id = c.id
LEFT JOIN retours_client rc
    ON rc.client_id = c.id
ORDER BY v.total_achats DESC;
