WITH RECURSIVE hierarchie AS (
    SELECT id, manager_id, nom, 1 AS niveau
    FROM employes
    WHERE manager_id IS NULL
    UNION ALL
    SELECT e.id, e.manager_id, e.nom, h.niveau + 1
    FROM employes e
    JOIN hierarchie h ON e.manager_id = h.id
)
SELECT nom, niveau
FROM hierarchie
ORDER BY niveau, nom;
