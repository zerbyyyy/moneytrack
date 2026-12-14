# Journal des versions

Toutes les évolutions notables du projet sont consignées ici.
Format inspiré de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/), versions selon le [versionnage sémantique](https://semver.org/lang/fr/).

## [Non publié]

### Ajouté

- Monorepo npm : API (`apps/api`), interface (`apps/web`), package partagé (`packages/shared`).
- Schéma Prisma issu du dossier de cadrage : utilisateurs, comptes, transactions, catégories, règles, imports, budgets.
- Logique métier testée : empreinte anti-doublon des lignes importées, catégorisation par règles, normalisation des montants et libellés.
- Middleware d'authentification JWT et gestion centralisée des erreurs.
- Page d'accueil accessible indiquant l'état de l'API.
- Docker Compose (Nginx, API, PostgreSQL 16) et configuration Nginx avec en-têtes de sécurité.
- Intégration continue GitHub Actions, analyse CodeQL, Dependabot, modèles de tickets et de pull request.
- Limitation globale du débit des requêtes sur l'API.

### Modifié

- Réorganisation du dépôt en trois dossiers à la racine : `frontend/` (ex-`apps/web`), `backend/` (ex-`apps/api`) et `shared/` (ex-`packages/shared`), pour rendre la séparation front / back plus lisible. Les noms des paquets npm ne changent pas.

### Sécurité

- Passage à Zod 4.6.7 et à `deepmerge-ts` 8 (sous-dépendance de Prisma) pour corriger 4 vulnérabilités de sévérité élevée signalées par `npm audit`.
- Forçage de `effect` en 3.22.x via `overrides` (sous-dépendance de Prisma) pour corriger une vulnérabilité de déni de service par expression régulière (ReDoS, GHSA-7589-6fvf-x4pw), en conservant Prisma 6.19.3 : `npm audit fix` proposait de rétrograder Prisma en 6.12.0, ce qui désynchronisait le CLI et le client.
- Mise à jour de `cross-spawn` en 7.1.2 (sous-dépendance d'`argon2`, via `cross-env`) pour corriger des vulnérabilités critiques d'injection de commandes sous Windows signalées par `npm audit`.