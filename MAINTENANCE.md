# Maintenance de DataShare

## Périmètre et état

Procédure pour l'environnement local Docker, mise à jour le 11 décembre 2026. Toutes les commandes partent de la racine du projet. Les opérations portent sur le projet Compose datashare. Le projet reste configuré pour le développement local.

## Fréquence et responsabilités

| Quand | Action | Critère de réussite |
| --- | --- | --- |
| À chaque modification | Tests API/React, lint, compilation | Aucune erreur |
| Avant une livraison | Couverture, parcours navigateur, audits | Couverture des lignes ≥ 70 % par partie ; tous les parcours passent |
| Chaque semaine de développement | Audits Composer/npm et lecture des avis | Alertes analysées dans SECURITY.md |
| Avant mise à jour ou migration | Sauvegarde coordonnée PostgreSQL/SeaweedFS | Sauvegarde complète et restauration vérifiable |
| Chaque mois | Vérification des sauvegardes, espace disque, logs et purge | Aucun échec répété, capacité disponible |
| Après modification d'un transfert critique | Mesure du téléchargement | Budget PERF.md respecté ou écart expliqué |

La personne qui reprend le projet réalise ces contrôles et date les résultats. Un retour d'un mentor ou d'un testeur extérieur peut être ajouté au suivi des anomalies.

## Démarrer et diagnostiquer

~~~powershell
docker compose -p datashare up -d --wait
docker compose -p datashare ps
docker compose -p datashare logs --tail 100 php expiry-worker
docker compose -p datashare logs --no-log-prefix --tail 100 web
~~~

Vérifier ensuite /api/health (PostgreSQL), /api/docs et un dépôt/téléchargement de petit fichier (SeaweedFS). Le endpoint health ne vérifie pas le stockage S3.

Pour une page blanche causée par le cache de dépendances Vite :

~~~powershell
docker compose -p datashare restart frontend
~~~

Recharger le navigateur. Après recréation de PHP ou du frontend, Nginx peut conserver une ancienne adresse interne :

~~~powershell
docker compose -p datashare exec -T web nginx -t
docker compose -p datashare exec -T web nginx -s reload
~~~

## Dépendances et correctifs

1. Sauvegarder les données, puis travailler sur une branche locale dédiée.
2. Exécuter scripts/security.ps1 et consulter les avis.
3. Mettre à jour uniquement les familles concernées et conserver les fichiers de verrouillage.
4. Relancer scripts/test.ps1 -Coverage et les huit parcours Playwright.
5. Vérifier le contrat Swagger, l'installation vierge et le parcours de partage.
6. Consigner versions, résultats et risques. Faire le commit seulement après revue.

Exemples pour une maintenance future :

~~~powershell
docker compose -p datashare exec -T php composer outdated --direct
docker compose -p datashare exec -T frontend npm outdated
docker compose -p datashare exec -T php composer update "symfony/*" --with-all-dependencies
~~~

Une mise à jour majeure de Node, npm, Symfony, PostgreSQL ou SeaweedFS doit être préparée séparément. Éviter les mises à jour forcées automatiques qui contournent les contraintes de versions.

## Sauvegarde coordonnée

Les éléments nécessaires à une restauration sont la base PostgreSQL, le volume SeaweedFS, les secrets .env et les clés JWT. Les dépendances se réinstallent à partir des lockfiles. Les informations pgAdmin ne sont pas indispensables au fonctionnement de l'application.

Prévoir un répertoire local daté sous .local/backups, ignoré par Git et Docker. Les archives contiennent des données personnelles et des secrets et doivent rester dans un emplacement protégé.

Suspendre les écritures pendant la sauvegarde, y compris les interventions dans pgAdmin :

~~~powershell
New-Item -ItemType Directory -Force .local/backups | Out-Null
docker compose -p datashare stop php expiry-worker
docker compose -p datashare exec -T database sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f /tmp/datashare.dump'
docker compose -p datashare cp database:/tmp/datashare.dump .local/backups/database.dump
docker compose -p datashare stop seaweedfs
~~~

Archiver le volume datashare_seaweed_data à l'arrêt, par exemple avec un conteneur temporaire ayant un montage en lecture seule de ce volume et un montage du dossier de sauvegarde. Commande PowerShell :

~~~powershell
$backupDirectory = (Resolve-Path .local/backups).Path
docker run --rm --mount type=volume,source=datashare_seaweed_data,target=/data,readonly --mount "type=bind,source=$backupDirectory,target=/backup" alpine:3.23 tar czf /backup/seaweed.tgz -C /data .
Copy-Item -LiteralPath .env -Destination .local/backups/app.env
Copy-Item -LiteralPath backend/config/jwt -Destination .local/backups/jwt -Recurse
docker compose -p datashare up -d --wait
docker compose -p datashare exec -T web nginx -s reload
~~~

Vérifier les codes de sortie et l'intégrité des archives avant de considérer la sauvegarde valide. Employer un nouveau dossier daté à chaque exécution, afin de conserver plusieurs points de restauration. La procédure ci-dessus est un guide opératoire ; elle n'a pas été exécutée sur les données personnelles pendant la vérification du 11 décembre.

## Restauration

Faire un premier essai dans un projet Compose distinct et des volumes vides, avec d'autres ports. Conserver l'association entre le dump et l'archive SeaweedFS d'un même instant.

1. Recréer la configuration avec les secrets et les clés sauvegardés.
2. Démarrer PostgreSQL et copier le dump dans son conteneur.
3. Restaurer le dump avec pg_restore dans une base vide appartenant à cet environnement isolé.
4. Restaurer seaweed.tgz dans le volume SeaweedFS vide, service arrêté.
5. Démarrer SeaweedFS, puis PHP, le frontend et Nginx.
6. Vérifier les migrations, le healthcheck, un compte, l'historique et l'identité d'un contenu téléchargé.

Exemple de commande dans le conteneur PostgreSQL de restauration, après avoir créé une base vide :

~~~sh
pg_restore --exit-on-error --no-owner -U "$POSTGRES_USER" -d "$POSTGRES_DB" /tmp/datashare.dump
~~~

Ne pas restaurer sur la base de travail sans avoir vérifié l'environnement cible et conservé une sauvegarde de son état actuel. Une restauration des données n'est pas couverte par un simple retour Git.

## Migrations et retour arrière

Les scripts d'installation appliquent les migrations Doctrine. Lire chaque migration avant application. Pour un correctif applicatif, revenir à la version précédente et réinstaller ses dépendances peut suffire. Pour une migration qui transforme ou supprime des données, utiliser une migration corrective ou une restauration coordonnée. Ne pas exécuter aveuglément une migration down sur des données utiles.

## Purge et historique

expiry-worker exécute la purge chaque minute lorsque Docker fonctionne. L'échéance expires_at bloque immédiatement le téléchargement. La purge supprime ensuite le contenu S3 et renseigne content_deleted_at. Les métadonnées restent dans l'historique. Une purge échouée peut être réessayée :

~~~powershell
docker compose -p datashare exec -T php php bin/console app:files:purge-expired
~~~

Surveiller les échecs du worker et les contenus dont content_deleted_at reste vide après expiration. La durée de conservation des métadonnées est à définir avec le responsable du projet ; aucune purge automatique de l'historique n'est activée.

## Traitement d'une anomalie

Noter le scénario, la date, le résultat attendu, le statut HTTP et l'identifiant X-Request-ID, sans recopier de mot de passe ou de lien privé. Reproduire sur des données de test, ajouter un test de régression adapté, corriger, exécuter les suites concernées puis le parcours critique. Documenter le résultat et la décision dans les fichiers de qualité.

## Vérification d'installation vierge

~~~powershell
.\scripts\verify-install.ps1
~~~

Le script exporte les fichiers non ignorés vers un dossier temporaire, génère de nouveaux secrets et utilise le projet datashare-install-check suivi d’un identifiant aléatoire avec les ports 18088 et 15058. Il vérifie l'installation, les migrations, PostgreSQL, OpenAPI, l'inscription et la connexion, puis arrête et retire uniquement ses conteneurs. Les volumes de vérification sont conservés. Chaque exécution crée un nom de projet unique pour obtenir des volumes vides. Les ports de vérification doivent être disponibles. Les secrets des volumes de travail ne sont jamais réinitialisés par ce contrôle.

Ce contrôle valide la copie de travail complète. Un clone distant doit être testé à nouveau après la publication des changements, quand elle sera autorisée.
