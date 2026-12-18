# DataShare

Application de partage de fichiers.

## Stack

React et TypeScript avec Vite ; API Symfony 7.4 et PHP 8.4 ; Doctrine et PostgreSQL 17 ; Nginx ; pgAdmin 4 pour l'administration locale. Les dépendances sont verrouillées dans `composer.lock` et `package-lock.json`.

## Installation locale

Prérequis : Docker Desktop démarré en mode conteneurs Linux et PowerShell. Vérifier que les ports 8088 et 5058 sont disponibles ; les changer dans `.env` si nécessaire. Le nom Compose réservé à ce projet est `datashare`.

Depuis la racine du projet :

```powershell
.\scripts\setup.ps1
```

Le script crée les secrets locaux si `.env` est absent, construit PHP, installe les dépendances, génère les clés JWT si elles sont absentes, applique les migrations et démarre les services. Il ne remplace pas les secrets existants et ne supprime aucun volume.

- Application : http://localhost:8088
- Interface interactive Swagger UI : http://localhost:8088/api/docs
- API de disponibilité : http://localhost:8088/api/health
- pgAdmin : http://localhost:5058

La configuration Compose est destinée au développement local. Les serveurs Vite et le mode debug Symfony ne constituent pas un déploiement de production.

## Compte pgAdmin

Se connecter avec `PGADMIN_DEFAULT_EMAIL` et `PGADMIN_DEFAULT_PASSWORD` du fichier `.env`. Dans le groupe DataShare, ouvrir le serveur « DataShare local » et saisir `POSTGRES_PASSWORD`.

Le serveur est préconfiguré avec l'hôte `database`, le port `5432`, la base `datashare` et l'utilisateur `datashare`. En cas de modification de ces deux derniers paramètres dans `.env`, adapter aussi `docker/pgadmin/servers.json`. PostgreSQL n'a pas de port publié sur Windows. Le compte pgAdmin est indépendant des comptes de l'application.

## Commandes courantes

```powershell
docker compose -p datashare up -d
docker compose -p datashare ps
docker compose -p datashare logs --tail 50 web php frontend
docker compose -p datashare stop
```

Toutes les commandes sont limitées au projet `datashare`. Les volumes conservent les bases, les paramètres pgAdmin et les dépendances après un arrêt. Modifier le mot de passe PostgreSQL dans `.env` après sa première initialisation ne change pas automatiquement celui stocké dans la base.

## Authentification

Créer un compte sur `/inscription`, puis se connecter sur `/connexion`. Le mot de passe comporte au moins 8 caractères et est haché avec Argon2id. Le JWT expire après huit heures. La session est conservée dans sessionStorage pour survivre aux actualisations du même onglet et prend normalement fin à sa fermeture. La déconnexion efface la session locale ; un JWT précédemment copié reste valide jusqu'à son expiration.

## Dépôt de fichiers

Le script d'installation démarre SeaweedFS et crée les identifiants S3 dans le fichier local `.env` si nécessaire. Le bucket privé `datashare-files` est accessible via le réseau Docker. Les données sont conservées dans le volume `datashare_seaweed_data`.

Dans Swagger, après authentification, ouvrir `POST /api/files`, choisir un fichier dans le champ `file` et exécuter la requête. Le champ facultatif `expiresInDays` accepte les entiers de 1 à 7 et vaut 7 par défaut. La limite est de 1 000 000 000 octets. Le serveur refuse les fichiers vides et certains formats exécutables ou actifs, selon l'extension et le type détecté.

La réponse 201 fournit les métadonnées et le lien de partage. Le lien ouvre une page publique présentant les métadonnées avant un téléchargement déclenché par le destinataire. Le service `expiry-worker` supprime les contenus expirés et conserve leurs métadonnées dans l’historique toutes les minutes quand Docker tourne.

## Organisation

```text
backend/     API, entités, migrations et tests PHP
frontend/    Interface React et tests navigateur
docker/      Configuration PHP, Nginx et pgAdmin
scripts/     Installation et vérifications
doc/         Architecture et contrat d'interface
compose.yaml
```

Consulter [l'architecture](doc/architecture.md), [le contrat d'authentification](backend/config/openapi/auth.yaml), [les tests](TESTING.md) et [la sécurité](SECURITY.md).


## Documentation interactive

Swagger UI : http://localhost:8088/api/docs
Contrat JSON : http://localhost:8088/api/docs.jsonopenapi

API Platform est intégré à Symfony. Les contrôleurs d'authentification existants sont documentés par une fabrique OpenAPI utilisant backend/config/openapi/auth.yaml. Aucune collection publique d'utilisateurs n'est exposée.

Dans Swagger : ouvrir POST /api/auth/login, cliquer Try it out, saisir email et password, puis Execute. Copier accessToken, cliquer Authorize et coller le jeton seul. GET /api/me permet ensuite de vérifier son profil. Les opérations exécutées modifient réellement la base locale. L'autorisation n'est pas conservée après rechargement.

## Vérifications et maintenance

~~~powershell
.\scripts\test.ps1 -Coverage
.\scripts\security.ps1
node scripts/performance.mjs
docker compose -p datashare logs --no-log-prefix --since 15m web | node scripts/log-metrics.mjs
~~~

Les parcours Chrome se lancent depuis frontend avec npm run test:e2e et PLAYWRIGHT_CHANNEL=chrome si Chrome est installé. Voir [TESTING.md](TESTING.md) pour les commandes, les critères et les rapports. Les tests API emploient datashare_test et le bucket datashare-tests ; les parcours navigateur et le benchmark créent des comptes de test en développement.

Le suivi de livraison comprend [SECURITY.md](SECURITY.md), [PERF.md](PERF.md) et [MAINTENANCE.md](MAINTENANCE.md). Les captures et résumés retenus comme preuves sont dans doc/quality. Les rapports complets régénérables de couverture sont ignorés par Git.

Pour vérifier l'installation dans une copie vierge avec des ports et un projet Docker distincts, utiliser scripts/verify-install.ps1. Les scripts ne créent aucun commit et ne publient aucun code.
