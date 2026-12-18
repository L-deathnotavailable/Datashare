# Tests de DataShare

## Plan de tests et critères d'acceptation

| Fonctionnalité critique | Type et outil | Critère d'acceptation |
| --- | --- | --- |
| Inscription | Fonctionnel PHPUnit + composant React + E2E | E-mail unique normalisé, mot de passe haché, validation explicite |
| Connexion et session | Fonctionnel PHPUnit + unité/composant Vitest + E2E | JWT valide, huit heures, restauration dans l'onglet, déconnexion effective |
| Dépôt | Intégration PostgreSQL/S3 + composant + E2E | Un fichier valide stocké avec propriétaire, durée et jeton ; refus des entrées invalides |
| Consultation et téléchargement | Intégration S3 + composant + E2E | Métadonnées avant transfert, contenu téléchargé identique, accès public par jeton |
| Liste et suppression | Intégration + composant + E2E | Isolation des comptes, confirmation/annulation, disparition après suppression |
| Expiration et prolongation | Intégration + composant | Sept jours maximum après dépôt ; refus d'un lien expiré ; recontrôle au clic |
| Purge et historique | Intégration PostgreSQL/S3 | Contenu effacé, métadonnées conservées, purge répétable |
| Contrat Swagger | Fonctionnel PHPUnit | Paramètres id/token requis et routes documentées |
| Erreurs de stockage/réseau | Fonctionnel et composants | Message exploitable, aucune erreur technique révélée dans la réponse |

Les tests de fonctionnalité traversent le kernel Symfony. Les tests de fichiers utilisent réellement PostgreSQL et SeaweedFS et servent aussi de tests d'intégration. Les tests Vitest portent sur les composants et les fonctions JavaScript isolées. Les scénarios Playwright utilisent le navigateur et les services réels.

## Un problème corrigé grâce aux tests

Lors de la vérification du contrat OpenAPI généré par Symfony, les paramètres de chemin `id` et `token` manquaient dans Swagger. Par exemple, la route `GET /api/shares/{token}/download` a besoin du jeton de partage pour savoir quel fichier télécharger. Avec cette déclaration manquante, Swagger ne pouvait pas proposer le champ nécessaire pour tester la route via « Try it out ».

Ce problème pouvait passer inaperçu lors d'un essai manuel depuis React. L'application construit elle-même l'URL à partir du lien de partage, donc un téléchargement réussi dans l'interface ne vérifie pas ce que Swagger expose.

Le générateur OpenAPI a été corrigé pour reprendre les paramètres déclarés dans le fichier de configuration. Le test PHPUnit `testSwaggerDocumentsTheRequiredRouteParameters` appelle `/api/docs.jsonopenapi` et vérifie que le téléchargement expose un paramètre `token` obligatoire, que la suppression expose le paramètre `id` et que la route de prolongation expose l'opération `PATCH`. Si une modification du générateur ou de sa configuration fait disparaître l'un de ces éléments, le test échouera au prochain lancement de la suite. [Code du test](backend/tests/Functional/FilesTest.php) · [Rapport PHPUnit](doc/quality/phpunit-results.xml)

## Exécuter les vérifications

Docker Desktop doit être démarré en mode conteneurs Linux. Depuis la racine, après modification du Dockerfile ou des dépendances :

~~~powershell
docker compose -p datashare build php
docker compose -p datashare run --rm --no-deps frontend npm ci
.\scripts\test.ps1 -Coverage
~~~

Sans rapport de couverture, scripts/test.ps1 lance aussi PHPUnit, Vitest, la compilation, le budget du front et le lint. Tout échec interrompt le script.

La couverture des lignes doit atteindre 70 % par partie. Le script vérifie le rapport Clover du back. Vitest applique également un seuil de 70 %. Les fichiers non exécutés restent dans le calcul : backend/src au complet, frontend/src sauf main.tsx (montage de React). Les dépendances et les tests sont exclus. PCOV mesure les lignes ; il ne fournit pas la couverture des branches. V8 mesure aussi les branches du front.

## Résultats de la vérification du 11 décembre 2026

| Suite / contrôle | Résultat |
| --- | --- |
| PHPUnit | 20 tests, 130 assertions, réussis |
| Couverture PHP des lignes | 87,07 % (256/294), seuil 70 % respecté |
| Vitest | 27 tests réussis |
| Couverture front des lignes | 86,85 %, seuil 70 % respecté |
| Couverture front des branches | 77,91 % |
| Compilation / lint | Réussis après exclusion explicite des rapports générés |
| Budget des assets | JS gzip et CSS gzip sous les budgets définis dans PERF.md |
| Installation vierge | Script, migrations, PostgreSQL, OpenAPI, inscription et connexion validés |

Les deux tests PHP ajoutés pendant la revue vérifient le contenu absent en S3 et les paramètres des routes dans Swagger. Un test React vérifie qu'un lien devenu expiré après ouverture affiche une erreur lors du clic de téléchargement.

Les scénarios de validation créent volontairement des erreurs HTTP. Les exceptions 400/404/409/410/415 attendues sont journalisées au niveau debug dans l'environnement test. Une vraie erreur serveur ou un échec d'assertion reste visible.

## Rapports et preuves

- backend/coverage/index.html et clover.xml : couverture PHP régénérable.
- backend/coverage/phpunit.xml : JUnit produit par le script de test.
- frontend/coverage/index.html et lcov.info : couverture React régénérable.
- frontend/coverage/vitest.xml : résultat JUnit Vitest produit par le script.
- doc/quality/phpunit-results.xml et vitest-results.xml : snapshots retenus comme preuves.
- doc/quality/backend-coverage.png et frontend-coverage.png : captures des rapports réels.
- doc/quality/installation.json : résultat de l'installation dans une copie vierge.
- doc/quality/e2e-summary.json : bilan du dernier passage navigateur retenu.

Le passage du 11 décembre a terminé les huit scénarios ensemble : huit réussis, zéro échec, zéro ignoré et zéro instable, en environ 90 secondes. Une tentative précédente avait atteint la limite d’inscription ; elle a été rejouée après la fenêtre normale, sans désactiver la protection.

Les rapports complets régénérables sont ignorés par Git. Les snapshots de doc/quality sont destinés à la documentation et doivent être revus avant publication. Aucun commit ni publication n'est réalisé par les scripts.

## Isolement des données

Les tests PHP refusent de nettoyer une base dont le nom ne finit pas par _test. Ils utilisent datashare_test et le bucket datashare-tests, séparés des données de développement. Ils suppriment leurs objets et données SQL en fin de scénario. Ne pas exécuter deux suites PHP simultanément sur cette base.

Les tests React simulent les appels API. jsdom simule les méthodes du dialogue HTML, dont le fonctionnement dans un navigateur est également testé avec Playwright.

## Parcours navigateur

Démarrer l'application :

~~~powershell
docker compose -p datashare up -d --wait
~~~

Depuis frontend avec Node compatible et Chrome :

~~~powershell
npm ci
$env:PLAYWRIGHT_CHANNEL = 'chrome'
$env:PLAYWRIGHT_HTML_OPEN = 'never'
npm run test:e2e -- --reporter=list,html
~~~

Huit scénarios, quatre sur ordinateur et quatre en émulation mobile :
- inscription, connexion, maintien après actualisation et déconnexion ;
- refus des identifiants incorrects ;
- confirmation de mot de passe et absence de débordement horizontal ;
- dépôt, consultation et téléchargement dans un contexte sans compte, annulation puis confirmation de suppression, invalidation du lien.

Le contenu téléchargé est comparé aux octets envoyés. Les captures de la page de partage et de la confirmation sont dans frontend/test-results. Le contexte destinataire reprend le format d'écran et l'émulation mobile du scénario.

Playwright crée des comptes de test en développement. Son fichier est supprimé à la fin ; les comptes restent. Les protections d'inscription restent actives. Les mesures de performance créent aussi un compte, donc ne pas enchaîner des campagnes au-delà de cinq inscriptions par IP en quinze minutes. Un HTTP 429 doit être interprété comme une limite atteinte : attendre la fenêtre indiquée, puis rejouer la suite entière.

~~~powershell
npx playwright show-report
~~~

Les traces et rapports sont dans frontend/test-results et frontend/playwright-report. Le lint les ignore explicitement via .oxlintignore.

## Autres contrôles et limites

Les scans sont dans SECURITY.md, la charge et les logs structurés dans PERF.md, les procédures de mise à jour et de correction dans MAINTENANCE.md.

Les tests ne prouvent pas l'absence de tout bug. Les branches non exercées incluent notamment des pannes de stockage ou de réseau en cours de transfert. L'émulation mobile ne remplace pas un essai sur appareil physique. Les essais réels de la limite de 1 Go validés séparément par la porteuse du projet restent complémentaires aux tests automatisés. Les options non implémentées (mot de passe de partage, tags et dépôt anonyme) sont hors périmètre.

La revue a été faite à partir des captures fournies, des parcours exécutés et du code. La conformité pixel par pixel à Figma et un audit d'accessibilité formel n'ont pas été certifiés. Un retour d'utilisateur extérieur reste une recommandation pour la présentation finale.

Bilan consolidé du passage final dans [doc/quality/summary.json](doc/quality/summary.json). Les pourcentages front reprennent la troncature à deux décimales du rapport Vitest.

Le choix du fichier déclenche un contrôle local immédiat : taille, fichier vide, extension, type annoncé par le navigateur et nom. Les tests vérifient notamment le refus sans appel API, la limite exacte de 1 000 000 000 octets et le remplacement par un fichier valide. Le serveur conserve la validation du contenu réel.
