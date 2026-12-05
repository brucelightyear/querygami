SELECT
    t.client_id,
    t.nb_commandes
FROM (
    SELECT o.client_id, COUNT(*) AS nb_commandes
    FROM commandes o
    GROUP BY o.client_id
) AS t
WHERE t.nb_commandes > 10;
