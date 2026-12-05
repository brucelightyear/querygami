SELECT
    e.nom AS employe,
    m.nom AS manager
FROM employes e
LEFT JOIN employes m
    ON m.id = e.manager_id;
