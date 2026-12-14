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
- Authentification (US-01) côté API : inscription, connexion, renouvellement de session et déconnexion. Mots de passe hachés en Argon2id, jeton d'accès JWT de 15 minutes, jeton de rafraîchissement en cookie `httpOnly`, `Secure`, `SameSite=Strict`, stocké haché et renouvelé à chaque usage (rotation avec détection de réutilisation).
- Limitation des tentatives de connexion : 5 échecs par compte et 10 par adresse IP sur 15 minutes.
- Pages de connexion et d'inscription (US-01) conformes aux wireframes, accessibles (libellés, erreurs reliées aux champs, alerte annoncée aux lecteurs d'écran, règle du mot de passe vérifiée pendant la saisie), avec restauration de la session au rechargement.

### Modifié

- Réorganisation du dépôt en trois dossiers à la racine : `frontend/` (ex-`apps/web`), `backend/` (ex-`apps/api`) et `shared/` (ex-`packages/shared`), pour rendre la séparation front / back plus lisible. Les noms des paquets npm ne changent pas.

### Sécurité

- Passage à Zod 4.6.7 et à `deepmerge-ts` 8 (sous-dépendance de Prisma) pour corriger 4 vulnérabilités de sévérité élevée signalées par `npm audit`.
- Forçage de `effect` en 3.22.x via `overrides` (sous-dépendance de Prisma) pour corriger une vulnérabilité de déni de service par expression régulière (ReDoS, GHSA-7589-6fvf-x4pw), en conservant Prisma 6.19.3 : `npm audit fix` proposait de rétrograder Prisma en 6.12.0, ce qui désynchronisait le CLI et le client.
- Mise à jour de `cross-spawn` en 7.1.2 (sous-dépendance d'`argon2`, via `cross-env`) pour corriger des vulnérabilités critiques d'injection de commandes sous Windows signalées par `npm audit`.
