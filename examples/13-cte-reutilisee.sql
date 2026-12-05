WITH commandes_payees AS (
    SELECT o.id, o.client_id, o.montant, o.date_commande
    FROM commandes o
    WHERE o.statut = 'PAYEE'
)
SELECT
    a.client_id,
    a.montant AS montant_courant,
    b.montant AS montant_precedent
FROM commandes_payees a
JOIN commandes_payees b
    ON b.client_id = a.client_id
   AND b.date_commande < a.date_commande;
