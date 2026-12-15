# Performances de DataShare

## Protocole reproductible

Mesure locale du 11 décembre 2026 avec Node, par scripts/performance.mjs, équivalent à un petit scénario de charge k6. Le script crée un compte de test, dépose un fichier aléatoire de 1 Mio, échauffe le téléchargement sur trois requêtes, puis réalise trente téléchargements avec un client et trente avec cinq clients simultanés. Il vérifie le statut, la taille et l'empreinte SHA-256 de chaque réponse. Il supprime le fichier à la fin ; le compte de test reste en développement.

Le temps côté client couvre la réponse complète et sa validation. Le débit est mesuré pendant chaque campagne, sans inclure le dépôt ni l'échauffement. Le total est de 63 téléchargements et un dépôt.

~~~powershell
node scripts/performance.mjs
~~~

Node est nécessaire sur le poste pour ce script. PERF_BASE_URL permet un autre port local. PERF_OUTPUT permet de choisir le rapport. Le script refuse une cible extérieure. Il faut une instance démarrée et attendre la fin d'une éventuelle fenêtre de limitation d'inscription.

Les budgets de ce scénario pédagogique sont 0 erreur et p95 inférieur à 2 000 ms pour le téléchargement du fichier de 1 Mio en local. Ils ne constituent pas une garantie de capacité de production. Le script retourne un échec si un budget est dépassé.

## Résultats

Rapport brut : [performance.json](doc/quality/performance.json). Mesure datée 2026-12-11T12:46:31.895Z.

| Clients simultanés | Requêtes | Échecs | Médiane | p95 | Requêtes/s | Débit utile |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 30 | 0 | 890.3 ms | 1232.0 ms | 1.09 | 1.09 Mio/s |
| 5 | 30 | 0 | 928.3 ms | 1280.1 ms | 4.69 | 4.69 Mio/s |

Le dépôt du fichier de 1 Mio a pris 1895.3 ms. Cette mesure unique de dépôt est indicative ; le budget porte sur les téléchargements répétés. Le p95 est le temps sous lequel se terminent 95 % des requêtes. Le nombre d'échantillons reste réduit.

## Interprétation et optimisations

Le téléchargement passe par Nginx, Symfony, la vérification d'expiration dans PostgreSQL et la lecture du contenu dans SeaweedFS. À cinq clients, le débit augmente tout en restant dans le budget mesuré. Les résultats s'appliquent au poste de développement avec PHP 8.4.28, Symfony 7.4.26, PostgreSQL 17 et SeaweedFS 4.53 dans Docker Desktop, HTTP sur boucle locale et mode debug. Une machine distante, un disque différent et le réseau changeraient ces résultats.

Le backend lit par blocs de 64 Kio pour éviter de charger un fichier entier en mémoire PHP. Content-Length permet au navigateur de connaître le volume attendu. X-Accel-Buffering: no désactive le buffering FastCGI du téléchargement pour éviter de recopier les gros contenus dans les fichiers temporaires Nginx. Ces choix bornent le travail mémoire applicatif ; le scénario de 1 Mio ne mesure pas le pic mémoire d'un transfert de 1 Go.

Les erreurs de stockage avant début du flux sont explicites (404 pour un contenu absent, 503 pour une indisponibilité). Une panne pendant un transfert démarré ne peut plus changer son statut HTTP. Les téléchargements interrompus et la reprise par Range ne sont pas inclus dans cette mesure.

## Budget du front compilé

Rapport : [bundle-budget.json](doc/quality/bundle-budget.json).

| Ressource | Mesure gzip | Budget gzip |
| --- | --- | --- |
| JavaScript total | 86008 octets | 102 400 octets (100 Kio) |
| CSS total | 2281 octets | 10 240 octets (10 Kio) |

Mesures réalisées par frontend/scripts/check-budget.mjs sur tous les assets JS/CSS de dist/assets. Le script est exécuté après compilation par scripts/test.ps1 et échoue au dépassement. Il s'agit du volume compressé théorique du build, distinct du serveur Vite de développement et de ses modules non regroupés.

## Logs structurés et métriques

Nginx produit une ligne JSON par requête avec les champs time, request_id, method, route, status, bytes, duration_seconds et upstream_seconds. X-Request-ID est aussi renvoyé dans la réponse. Les jetons et identifiants sont remplacés dans les noms de routes par des marqueurs. Les en-têtes d'authentification, les noms de fichiers, les corps et les paramètres de requête ne sont pas écrits dans ce journal d'accès.

~~~powershell
docker compose -p datashare logs --no-log-prefix --since 15m web | node scripts/log-metrics.mjs
~~~

L'analyse est enregistrée dans [log-metrics.json](doc/quality/log-metrics.json). Elle agrège les comptes de requêtes, erreurs 4xx/5xx, volumes, moyennes et p95 par route. Les durées Nginx incluent l'envoi au client. upstream_seconds permet de comparer le temps côté PHP et le temps total. Les logs peuvent mélanger des fichiers de tailles différentes et des refus attendus ; leur p95 ne doit pas être assimilé au benchmark homogène de 1 Mio.

Les contrôles ont également produit des refus d'identifiants, de liens supprimés et un HTTP 429 d'inscription. Ces 4xx sont interprétés selon le scénario. La supervision doit distinguer une erreur utilisateur attendue, une limite de tentatives et une erreur serveur 5xx.

Sur la fenêtre analysée, 803 requêtes ont été agrégées avec 0 erreur serveur 5xx. La route de téléchargement représente 66 requêtes, 66060386 octets transmis et un p95 Nginx de 1239 ms. Cette fenêtre mélange les essais de charge et les parcours, donc ces valeurs servent à la surveillance et ne remplacent pas le tableau de charge.

## Limites et prochaine mesure

Ce test court n'est pas un test de saturation ni d'endurance. Il ne valide pas 1 Go, la mémoire maximale, l'antivirus, un réseau distant, les requêtes Range, ni une configuration de production. Les essais de taille réels validés séparément ne sont pas une mesure de charge.

Avant une mise en ligne, répéter sur la cible avec un front statique, HTTPS, debug désactivé et des tailles de fichiers variées. Contrôler espace temporaire, disque, mémoire PHP et saturation du nombre de workers avant d'augmenter la concurrence.
