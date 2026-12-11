# Tests de DataShare

## Préparation

Docker Desktop doit être démarré en mode conteneurs Linux. Depuis la racine du projet, après mise à jour des dépendances ou du Dockerfile :

~~~powershell
docker compose -p datashare build php
docker compose -p datashare run --rm --no-deps frontend npm ci
~~~

## Tests API et composants React

~~~powershell
.\scripts\test.ps1
~~~

Le script démarre PostgreSQL et SeaweedFS, migre datashare_test, exécute PHPUnit et Vitest, compile React et lance le lint. Tout échec interrompt le script.

Les 18 tests fonctionnels Symfony couvrent l'authentification, les validations du dépôt, le téléchargement public, l'isolation des comptes, la suppression, la prolongation et l'historique après purge. Ils utilisent une vraie base datashare_test et le bucket S3 datashare-tests, séparés des données de développement. Le nettoyage SQL refuse une base dont le nom ne finit pas par _test. Les fichiers S3 créés sont nettoyés en fin de test. Éviter les exécutions concurrentes sur la même base de test.

Les 17 tests Vitest utilisent React Testing Library et jsdom. Les appels réseau sont simulés pour vérifier les comportements du front indépendamment du serveur. Ils couvrent le client API, le JSON et les formulaires de fichier, les erreurs réseau, la connexion persistante et son expiration, l'accueil, les filtres, la confirmation et l'annulation de suppression, le partage et la prolongation. Les méthodes natives du dialogue sont simulées dans jsdom ; leur fonctionnement réel est exercé avec Playwright.

## Couverture

~~~powershell
.\scripts\test.ps1 -Coverage
~~~

PCOV est installé dans l'image PHP et activé uniquement pour cette commande. PHPUnit produit :
- backend/coverage/index.html ;
- backend/coverage/clover.xml ;
- /app/var/test-results.xml dans le volume backend_var, rapport JUnit.

Vitest et le fournisseur V8 produisent :
- frontend/coverage/index.html ;
- frontend/coverage/lcov.info.

Le périmètre PHP est backend/src, y compris les migrations et la fabrique OpenAPI. Le périmètre React est frontend/src, sauf main.tsx, point de montage de React. Le code des dépendances et les tests sont exclus. PCOV mesure les lignes ; il ne fournit pas de couverture des branches. Les pourcentages front et back doivent être présentés séparément.

Résultats du 4 décembre 2026 :
| Suite | Résultat |
| --- | --- |
| PHPUnit | 18 tests, 113 assertions, réussis |
| Couverture PHP des lignes | 75,88 % (214/282) |
| Vitest | 17 tests sélectionnés |
| Couverture front des lignes | À recalculer pour cette sélection |

| Compilation / lint | Réussis, aucun avertissement de lint |

Ces taux ne garantissent pas l'absence de bugs. Les branches non couvertes restent visibles dans les rapports, notamment certains échecs de stockage, la copie du lien ou les réponses d'erreur des formulaires.

## Parcours navigateur

Démarrer les services :

~~~powershell
docker compose -p datashare up -d --wait
~~~

Depuis frontend sur Windows avec Node compatible et Chrome installé :

~~~powershell
npm ci
$env:PLAYWRIGHT_CHANNEL = 'chrome'
$env:PLAYWRIGHT_HTML_OPEN = 'never'
npm run test:e2e -- --reporter=list,html
~~~

Pour voir le navigateur, ajouter --headed. Pour ouvrir le rapport :

~~~powershell
npx playwright show-report
~~~

Playwright ignore les tests/unit réservés à Vitest. Trois parcours sont joués sur ordinateur et mobile, soit six tests :
- inscription, connexion, persistance après actualisation et déconnexion ;
- refus des identifiants incorrects ;
- confirmation du mot de passe et absence de débordement horizontal ;
Les parcours navigateur des fichiers et les tests React de la page de dépôt restent dans la copie de travail et seront commités avec cette page. Les rapports historiques de huit parcours et de 85,86 % de couverture front correspondaient à la copie de travail complète, qui contient ces fonctionnalités supplémentaires.

Les traces et rapports sont dans frontend/test-results et frontend/playwright-report. Ils sont exclus de Git et du lint, comme les rapports de couverture.

## Limites

Les tests navigateur sont distincts du calcul de couverture Vitest. L'émulation mobile ne remplace pas un essai sur appareil physique. Les essais réels de la limite de 1 Go réalisés séparément restent complémentaires au test React qui simule une taille excessive. Les options non implémentées (mot de passe de partage, tags et dépôt anonyme) ne sont pas couvertes.
