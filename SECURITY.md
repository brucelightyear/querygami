# Security policy · Politique de sécurité

[English](#english) · [Français](#français)

---

## English

### Supported versions

Querygami is in early development (0.x). Security fixes are made on the latest release only.

| Version | Supported |
| --- | --- |
| 0.1.x | ✅ |

### Reporting a vulnerability

**Do not open a public issue.** Use GitHub's private reporting instead: [Report a vulnerability](https://github.com/brucelightyear/querygami/security/advisories/new) (*Security* tab → *Report a vulnerability*).

Please include the affected version, a description of the issue, steps to reproduce and, if possible, a proposed fix. You can expect an acknowledgement within 7 days. Once a fix is available, the advisory will be published and you will be credited unless you prefer otherwise.

### Security model

- Submitted SQL is **parsed, never executed**. The application has no database connection.
- Analyses are bounded in size, token count, nesting depth, number of operators, duration and concurrency (see the `STM_*` settings).
- Submitted SQL is not logged unless `STM_LOG_SQL=true`.
- The application makes no request to third-party services and loads no resource from a CDN.
- The production frontend is served by nginx with a strict Content-Security-Policy.

Querygami is designed to run on a trusted network or locally. It has no authentication: do not expose it publicly without placing it behind your own access control.

---

## Français

### Versions prises en charge

Querygami est en début de développement (0.x). Les correctifs de sécurité ne sont apportés qu'à la dernière version.

| Version | Prise en charge |
| --- | --- |
| 0.1.x | ✅ |

### Signaler une vulnérabilité

**N'ouvrez pas d'issue publique.** Utilisez plutôt le signalement privé de GitHub : [Signaler une vulnérabilité](https://github.com/brucelightyear/querygami/security/advisories/new) (onglet *Security* → *Report a vulnerability*).

Indiquez la version concernée, une description du problème, les étapes pour le reproduire et, si possible, une proposition de correctif. Un accusé de réception vous parviendra sous 7 jours. Une fois le correctif disponible, l'avis sera publié et vous serez crédité, sauf si vous préférez le contraire.

### Modèle de sécurité

- Le SQL soumis est **analysé, jamais exécuté**. L'application n'a aucune connexion à une base de données.
- Les analyses sont bornées en taille, en nombre de jetons, en profondeur d'imbrication, en nombre d'opérateurs, en durée et en concurrence (voir les réglages `STM_*`).
- Le SQL soumis n'est pas journalisé, sauf si `STM_LOG_SQL=true`.
- L'application n'envoie aucune requête à un service tiers et ne charge aucune ressource depuis un CDN.
- En production, le frontend est servi par nginx avec une Content-Security-Policy stricte.

Querygami est conçu pour fonctionner en local ou sur un réseau de confiance. Il n'a pas d'authentification : ne l'exposez pas publiquement sans le placer derrière votre propre contrôle d'accès.
