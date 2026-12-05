SELECT
    r.nom AS region,
    SUM(f.chiffre_affaires) AS ca,
    SUM(f.chiffre_affaires - f.cout_achat) AS marge_brute,
    ROUND(100.0 * SUM(f.chiffre_affaires - f.cout_achat)
          / NULLIF(SUM(f.chiffre_affaires), 0), 2) AS taux_marge,
    SUM(CASE WHEN f.canal = 'WEB' THEN f.chiffre_affaires ELSE 0 END) AS ca_web
FROM faits_ventes f
JOIN regions r
    ON r.id = f.region_id
JOIN calendrier k
    ON k.date_jour = f.date_vente
WHERE k.annee = 2026
GROUP BY r.nom
HAVING SUM(f.chiffre_affaires) > 0
ORDER BY marge_brute DESC;
