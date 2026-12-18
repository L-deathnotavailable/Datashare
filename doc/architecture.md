# Architecture technique

## Exécution locale

```mermaid
flowchart TD
    B["Navigateur"] -->|localhost:8088| N["Nginx"]
    N -->|Pages et ressources| F["React / Vite"]
    N -->|Requêtes API| P["Symfony / PHP-FPM"]
    P -->|Comptes et métadonnées| D[("PostgreSQL")]
    P -->|API S3| S["SeaweedFS"]
    S -->|Persistance des fichiers| V[("Volume seaweed_data")]
    A["pgAdmin · localhost:5058"] --> D
```

Le navigateur accède au front et à l'API par la même origine. Nginx et pgAdmin publient leurs ports sur `127.0.0.1`. PostgreSQL, PHP, Vite et SeaweedFS communiquent sur le réseau interne de Docker Compose. Avec le nom de projet par défaut, le réseau se nomme `datashare_default` et les volumes sont préfixés par `datashare_`.

Symfony utilise l'API S3 de SeaweedFS pour lire, écrire et supprimer les fichiers du bucket privé `datashare-files`. SeaweedFS conserve les contenus sur le volume `seaweed_data`. PostgreSQL conserve les comptes et les métadonnées des fichiers, dont la clé qui permet à Symfony de retrouver le contenu dans SeaweedFS. La base `datashare_test` est réservée aux tests PHP.

## Modèle de données

| Table | Rôle | État |
| --- | --- | --- |
| app_user | Comptes et authentification | Implémentée |
| stored_file | Propriétaire, nom, taille, type MIME, clé de stockage, jeton de partage, création, expiration et date de purge du contenu | Implémentée |
| tag | Libellé de 1 à 30 caractères, propriétaire et libellé normalisé | Option US08 |
| file_tag | Association entre fichier et tag ; clé composée unique | Option US08 |

Le dépôt exige un utilisateur connecté. `stored_file.owner_id` référence `app_user` et `stored_file.expires_at` fixe l'échéance du lien. Le worker `expiry-worker` lance la purge toutes les minutes. Après suppression du contenu dans SeaweedFS, il renseigne `content_deleted_at` et conserve les métadonnées pour l'historique.

Le modèle cible prévoit un propriétaire facultatif pour les dépôts anonymes (US07), des tags propres à chaque utilisateur (US08) et un hash facultatif du mot de passe de partage (US09).

## Consultation et téléchargement

La page `/s/{token}` appelle `GET /api/shares/{token}` pour afficher les métadonnées. Le clic sur « Télécharger » déclenche l'appel à `GET /api/shares/{token}/download`. Les deux routes vérifient la validité du lien et son expiration. Le destinataire peut y accéder sans compte.

## Tester les API

Swagger UI permet d'exécuter les requêtes depuis le navigateur via le bouton « Try it out ». Pour tester une route protégée, se connecter via `POST /api/auth/login` puis coller le jeton reçu dans « Authorize ». [Ouvrir Swagger UI sur `/api/docs`](http://localhost:8088/api/docs).
