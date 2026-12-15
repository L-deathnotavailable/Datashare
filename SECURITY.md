# Sécurité de DataShare

## Scan du 11 décembre 2026

Audits réalisés avec les fichiers de verrouillage complets, dépendances de développement incluses.

| Contrôle | Avant correctifs | Après correctifs |
| --- | --- | --- |
| composer audit | 33 avis sur 13 packages | Aucun avis ni package abandonné signalé |
| npm audit | 0 vulnérabilité connue | 0 vulnérabilité connue |

Les preuves brutes sont dans [doc/quality](doc/quality) : composer-audit-before.json, composer-audit.json et npm-audit.json. Les avis incluent leurs liens de référence et les versions concernées.

Les familles signalées étaient API Platform, Guzzle, lcobucci/jwt, Symfony et Twig. Les correctifs compatibles ont été installés, notamment API Platform 5.0.14, Symfony 7.4.26 et Twig 3.31.1. Les contraintes de versions et composer.lock ont été actualisés. Aucune alerte n'a été masquée ou placée dans une liste d'exclusion.

Certains avis portaient sur des fonctionnalités non utilisées directement, comme GraphQL, le worker HTTP ou Twig Sandbox. Les mises à jour ont été appliquées malgré cela pour corriger les dépendances transitives et éviter de conserver ces versions vulnérables. Les tests de régression sont décrits dans TESTING.md.

Reproduire les scans, application démarrée :

~~~powershell
.\scripts\security.ps1
~~~

Le script produit les deux rapports JSON et renvoie un échec si un audit échoue ou signale des alertes. Le résultat dépend de la base d'avis au jour du scan. Les images Docker et le système hôte n'ont pas fait l'objet d'un scan Trivy ; le périmètre du scan est celui des dépendances Composer/npm.

## Authentification et secrets

Les mots de passe de compte sont validés, hachés avec Argon2id via Sodium et ne sont pas retournés. Les adresses sont normalisées, avec une contrainte unique PostgreSQL.

Les JWT sont signés et valables huit heures. Ils sont transmis dans Authorization: Bearer et conservés dans sessionStorage dans l'onglet. Une actualisation restaure le compte. La déconnexion retire le jeton du navigateur ; un exemplaire déjà copié reste valable jusqu'à son expiration. Une fermeture de navigateur avec restauration de session peut également restaurer sessionStorage. Le serveur vérifie toujours la signature et l'échéance.

sessionStorage est accessible au JavaScript de l'origine : une faille XSS pourrait exposer le jeton. React échappe les noms de fichier lors du rendu et aucun HTML fourni par un utilisateur n'est inséré avec dangerouslySetInnerHTML. Le choix de huit heures améliore le confort mais augmente la durée d'utilisation possible d'un jeton volé. Une authentification par cookie HttpOnly avec renouvellement demanderait une conception supplémentaire.

La limitation des inscriptions reste à cinq tentatives par IP sur quinze minutes. Les connexions sont limitées par identifiant/IP et globalement par IP. Ces protections restent actives pendant les tests navigateur. Les tests PHPUnit vérifient les limites dans l'environnement test.

Les .env locaux, les clés JWT, Docorga et AGENTS.md sont ignorés par Git. Les sauvegardes .local sont également ignorées. Aucune clé secrète ou donnée privée n'est copiée dans doc/quality.

## Accès aux fichiers

Le dépôt, la liste, la suppression et la prolongation exigent un compte. Les requêtes SQL filtrent par propriétaire. Les requêtes DBAL sont paramétrées. Un autre compte reçoit un refus sans disposer du contenu.

Le lien public contient 32 octets aléatoires encodés en base64url, soit 256 bits d'aléa et 43 caractères. Toute personne possédant le lien peut consulter le partage actif et le télécharger. La protection par mot de passe reste une option non implémentée. Le jeton est conservé en base pour permettre au propriétaire de retrouver le lien.

Le backend valide un seul fichier, non vide, de 1 000 000 000 octets maximum. Il vérifie l'extension et le type détecté côté serveur. Les exécutables et formats actifs de la liste de refus sont bloqués. Ce filtre n'est pas un antivirus et n'inspecte pas récursivement les archives.

Les contenus sont dans un bucket S3 privé, accessible depuis le réseau Docker. Le contenu binaire n'est pas stocké dans PostgreSQL. Le téléchargement est forcé en pièce jointe avec un nom encodé et un type application/octet-stream. La réponse a Cache-Control: no-store et X-Content-Type-Options: nosniff.

L'expiration est contrôlée avant les métadonnées et avant le téléchargement. La purge supprime le contenu puis marque sa suppression en base. Les métadonnées et le jeton restent pour l'historique et pour expliquer qu'un ancien lien a expiré. La prolongation est réservée au propriétaire, avant expiration, dans les sept jours après le dépôt initial. La transaction et le verrou de ligne coordonnent prolongation et purge.

## Revue technique et corrections

| Constat | Action et vérification |
| --- | --- |
| Dépendances devenues vulnérables | Correctifs appliqués, audits avant/après conservés |
| Paramètres id/token absents du Swagger généré | Décorateur OpenAPI corrigé et test de régression ajouté |
| Objet manquant en S3 produisant une erreur générique | Réponse 404 explicite et test du contenu supprimé |
| Expiration entre consultation et clic | Nouvelle vérification avant navigation ; contrôle serveur conservé |
| Liste encore en erreur après récupération | Message effacé après un chargement réussi |
| Trace des jetons dans les logs d'accès | Routes anonymisées dans le JSON Nginx |

Les preuves d'audit complètent les tests fonctionnels. Il reste des cas d'échec non simulés, par exemple une panne réseau pendant un gros transfert. Les rapports de couverture montrent les branches non exercées.

## Déploiement et exploitation

Les services web et pgAdmin sont liés à 127.0.0.1. PostgreSQL et SeaweedFS n'exposent aucun port hôte. Le réseau Docker et les accès locaux doivent rester contrôlés.

La configuration actuelle utilise Vite, HTTP local et Symfony en debug. Avant une mise en production, préparer HTTPS, une compilation statique du front, APP_DEBUG=0, une politique de sécurité du contenu adaptée, des droits S3 restreints, des sauvegardes coordonnées, une rotation des secrets et une supervision. Aucun déploiement public n'a été réalisé.

Les logs d'accès Nginx ne contiennent ni Authorization, ni corps de requête, ni adresse e-mail, ni jeton de partage. Les logs de diagnostic PHP et SeaweedFS restent des données d'exploitation à protéger. Voir MAINTENANCE.md pour leur consultation et la politique de conservation à définir.
