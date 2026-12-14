# FinancIAl

Suivi personnel de patrimoine : Next.js statique, Supabase Auth/Postgres, graphiques Recharts. Interface sombre et responsive. Aucun serveur Next.js nécessaire.

## Démarrer

Node.js 22 recommandé.

```bash
npm ci
cp .env.example .env.local
npm run dev
```

L’application nécessite une configuration Supabase et une connexion pour afficher le portefeuille. Sans configuration, un message d’erreur est affiché ; aucun portefeuille fictif n’est chargé. Les données fictives sont réservées aux tests et ne sont pas incluses dans l’application.

## Navigation

L’onglet actif est mémorisé dans l’URL : `#dashboard`, `#actions`, `#scpi`, `#simulation` ou `#settings`. Le rechargement conserve la vue ; les liens directs, favoris et boutons précédent/suivant du navigateur sont pris en charge. Sans fragment reconnu, la vue d’ensemble est affichée. Ces fragments restent compatibles avec l’hébergement statique et les sous-chemins.

## Simulation

L’onglet **Simulation** compare jusqu’à trois scénarios, issus du portefeuille actuel, de l’allocation cible ou d’une page blanche. Les taux du portefeuille actuel sont préremplis avec les mêmes taux de placement que la vue d’ensemble. Pour l’allocation cible, ils sont pondérés par les montants détenus dans chaque catégorie. SCPI et Bricks alimentent les revenus distribués, avec une variation de valeur à zéro ; les autres catégories alimentent la variation de valeur, sans ajout de dividendes. Les poches sans référence et la page blanche restent à zéro. Ces taux restent des hypothèses explicites, pas des prévisions garanties. Les horizons proposés sont 5, 10, 15, 20 et 30 ans.

Les scénarios déjà sauvegardés ne sont pas écrasés automatiquement. Le bouton **Reprendre les taux du portefeuille** remplace uniquement les taux des lignes reconnues ; il conserve allocations, versements et choix de réinvestissement. Les nouvelles lignes gardent leur lien au placement ou à la catégorie même après renommage ; les anciennes lignes sont rapprochées par leur nom exact, sans rapprochement ambigu.

Dans la simulation, l’allocation est présentée et calculée par classe d’actifs comme dans le camembert : une ligne **SCPI**, une ligne **Actions** pour tous les placements actions (PEA, CTO et PEE), puis les autres catégories. Cela s’applique aussi aux scénarios déjà enregistrés. L’ancien regroupement ETF Monde rejoint la poche Actions ; les autres actifs du CTO (or, obligations, bitcoin…) restent dans leur propre catégorie. Les taux initiaux sont pondérés par l’allocation de départ puis arrondis à deux décimales : **seuls ces taux affichés sont utilisés dans le moteur**, identiquement pour le portefeuille et l’allocation cible. Aucun titre (par exemple CGI avec son taux propre) ne continue à capitaliser séparément derrière une poche affichée à un autre taux. Montants et répartitions des investissements libres sont additionnés. Les métadonnées des placements restent conservées pour la reprise des taux, mais la projection contient réellement une seule ligne par poche. Un ancien réinvestissement **Mixte** doit être remplacé explicitement par Oui ou Non avant calcul. Modifier une allocation ou une répartition conserve les proportions internes des sources. Aucun placement réel n’est fusionné.

La date de naissance facultative est stockée dans `portfolios.data.birthDate` au format `AAAA-MM-JJ`, sous les mêmes protections privées que le portefeuille. Elle ne figure pas dans le code ni dans les scénarios enregistrés localement. Si elle est renseignée, l’âge est affiché dans le graphique (axe supérieur et info-bulles), les horizons, les indicateurs et les étapes clés. Chaque âge est calculé à la date de projection, à partir du jour d’ouverture de l’écran, en tenant compte de l’anniversaire. Aucun schéma ni droit d’accès supplémentaire n’est nécessaire pour ce champ JSON.

- Chaque ligne sépare **Évolution du capital (%/an)**, **Revenus distribués (%/an)**, **Impôt (%)** et réinvestissement des revenus dans cette même ligne. Pour un ETF capitalisant, saisir la performance globale dans l’évolution du capital et laisser les revenus distribués à zéro. Les taux sont affichés et appliqués avec deux décimales maximum ; les opérations mensuelles conservent ensuite leur précision.
- Le capital initial et l’épargne personnelle sont arrondis à l’euro au chargement, à la saisie, au calcul et à l’enregistrement des simulations. Les pourcentages de répartition sont quantifiés à deux décimales en répartissant les centièmes résiduels pour totaliser exactement 100 %. Le moteur utilise ces mêmes pourcentages visibles, sans précision d’entrée cachée. Le portefeuille réel n’est pas arrondi ni modifié.
- L’investissement libre combine l’épargne personnelle mensuelle et un pourcentage des revenus non réinvestis. Sa répartition est indépendante de l’allocation initiale. Les revenus redirigés ne sont jamais comptés comme des apports personnels.
- Les revenus non réinvestis (sur leur poche ou via l’investissement libre) sont considérés comme consommés. Ils ne s’accumulent pas et sont exclus du patrimoine projeté, qui comprend uniquement les placements.
- Calcul mensuel, apports en fin de mois, sans rééquilibrage, frais ni délais de jouissance ; les achats fractionnés sont supposés possibles.

### Inflation et fiscalité (optionnelles)

Deux cases dans **Les règles du jeu** activent un aperçu du patrimoine net. Elles sont enregistrées avec le scénario dans `portfolios.data.simulationSettings` (`inflation`, `inflationEnabled`, `taxEnabled`) et n’effacent jamais les valeurs saisies quand on les décoche.

- **Inflation** : un taux annuel global (0 à 20 %, défaut 2). Le calcul reste nominal ; les montants affichés (courbe, cartes, camembert, axe, objectif) sont ramenés en euros d’aujourd’hui. Les apports sont actualisés mois par mois, pas en fin d’année. La courbe peut aussi rester en euros courants via le second affichage.
- **Fiscalité** : un taux effectif par poche, appliqué aux **revenus chaque année** et à la **plus-value à la sortie** sur le prix de revient. Une perte ne produit ni impôt ni crédit, et les versements ne sont jamais imposés. La plus-value SCPI est exonérée (plus-value immobilière après 22 ans d’IR et 30 ans de prélèvements sociaux) ; Bricks est traité comme un revenu du capital à la flat taxe.
- Le bouton **Fiscalité par enveloppe** recopie un barème indicatif : Livret A 0 %, PEA/PEE 18,6 %, assurance vie 24,7 %, CTO 31,4 %, SCPI 25 % (taux effectif France + Europe), Bricks 31,4 % (flat taxe). Pour l’assurance-vie : hypothèse d’un contrat de plus de 8 ans, fraction des primes éligible à 7,5 % d’IR + 17,2 % de prélèvements sociaux, hors abattement annuel. Ces taux restent modifiables : le champ est un taux effectif sur le rendement brut, pas un taux légal. Les taux déjà enregistrés ne sont pas remplacés automatiquement.
- **Fiscalité sur les gains futurs uniquement** : le prix de revient initial est supposé égal à la valeur actuelle. Les plus-values latentes déjà présentes aujourd’hui ne sont pas incluses dans l’impôt de sortie simulé.
- L’interrupteur **Avant impôt de sortie / Net d’impôt de sortie** (visible seulement si la fiscalité est active) bascule la valorisation : le net retire l’impôt de sortie hypothétique sur les gains futurs, sans jamais prélever ce montant du capital composé. Les deux affichages déduisent déjà les impôts sur les revenus, même réinvestis.
- Le total des impôts sur les revenus inclut ceux déduits avant réinvestissement sur leur propre poche. La ventilation des revenus encaissés hors de leur poche utilise uniquement les impôts correspondants, pour ne pas les déduire deux fois.
- Limites assumées : pas de fiscalité détaillée par pays, de retenues à la source, de crédits d’impôt, d’abattement assurance vie ni de transmission.

Le bouton **Enregistrer** sauvegarde les trois scénarios au maximum, l’horizon et les réglages d’inflation/fiscalité dans `portfolios.data.simulations`, `simulationHorizon` et `simulationSettings`, sous les mêmes protections privées que le portefeuille. Ils sont chargés sur les autres appareils après connexion au même compte. Cette sauvegarde explicite utilise la RPC existante `save_portfolio_checked` : elle refuse les sauvegardes concurrentes obsolètes, sans modifier les relevés, les objectifs, la date de naissance ni la date des montants. Aucun schéma ni droit supplémentaire n’est nécessaire.

Les modifications restent en **brouillon local par compte** avant de cliquer sur Enregistrer. Les anciennes simulations locales sont reprises. Au retour, un brouillon est restauré si sa version de départ est toujours actuelle ; sinon, la version en base est affichée et le brouillon reste disponible via **Restaurer le brouillon local**. Les erreurs de sauvegarde conservent le brouillon et ne sont jamais présentées comme un succès. Un effacement du stockage du site supprime les brouillons, pas les scénarios enregistrés en base. Éviter les appareils partagés : les brouillons peuvent contenir une copie des montants réels.

## Installer sur smartphone (PWA)

Depuis le site déployé en **HTTPS** (GitHub Pages convient) :

- **Android / Chrome** : appuyer sur « Installer FinancIAl » lorsque le navigateur le propose, ou ouvrir le menu ⋮ → Installer l’application / Ajouter à l’écran d’accueil.
- **iPhone / iPad** : ouvrir le site dans **Safari**, puis Partager → Sur l’écran d’accueil → Ajouter. Le bouton « Installer FinancIAl » rappelle ces étapes.

L’icône ouvre FinancIAl en fenêtre autonome, sans barre d’adresse. Le manifeste, les icônes et le service worker prennent en charge le sous-chemin GitHub Pages (`NEXT_PUBLIC_BASE_PATH`). L’installation n’est pas disponible depuis une simple adresse HTTP sur le réseau local ; utiliser HTTPS pour tester sur un téléphone (`localhost` est accepté uniquement sur l’appareil lui-même).

Une connexion Internet reste nécessaire pour consulter et modifier le portefeuille. Le service worker conserve **uniquement une page publique hors connexion**, jamais les réponses d’API, les pages du portefeuille ni les données d’authentification. La persistance habituelle de la session dans le navigateur reste inchangée.

## Configurer Supabase (étape manuelle)

1. Créer un projet Supabase.
2. Exécuter `supabase/schema.sql` dans le SQL Editor (une fois), puis appliquer **dans l’ordre** toutes les migrations de `supabase/migrations/` (`001_market.sql`, puis les fichiers horodatés). Les sections ci-dessous expliquent chacune d’elles.
3. Créer ton utilisateur dans Authentication → Users avec e-mail et mot de passe. Désactiver « Allow new users to sign up » dans les paramètres Auth.
4. Autoriser uniquement son UUID depuis le SQL Editor :

```sql
insert into public.portfolio_owner(user_id) values ('UUID_DE_TON_COMPTE');
```

5. Renseigner `NEXT_PUBLIC_SUPABASE_URL` et `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` dans `.env.local`, puis relancer le serveur. Utiliser exclusivement la clé publique/publishable (ou anon historique), **jamais service_role / secret**.
6. Se connecter. Les politiques RLS bloquent l’accès anonyme et tout compte non autorisé, même si une inscription était réactivée. L’autorisation n’est pas un simple contrôle d’interface.

Le portefeuille est pour l'instant un document JSONB privé versionné par ses relevés, associé au compte propriétaire. Les données de marché utilisent des tables séparées (voir ci-dessous) ; la normalisation complète des comptes/placements/relevés reste une évolution distincte. Les mises à jour du portefeuille sont atomiques et refusent désormais les sauvegardes concurrentes obsolètes via `save_portfolio_checked` (migration Boursosync requise). La synchronisation de marché ne connaît que les symboles publics. Le comparatif/Push est calculé dans Supabase avec les **poids relatifs et taux nécessaires**, sans transmettre le portefeuille à GitHub Actions. Le portefeuille réel n’est pas stocké localement, à l’exception des copies utilisées dans les simulations enregistrées (voir ci-dessus) ; Supabase conserve la session d’authentification dans le navigateur. Se déconnecter sur un appareil partagé.

## Synchronisation BoursoBank

L’extension Chrome est dans [`extension/`](extension/README.md), sans build et indépendante du déploiement Next.js. Lecture volontaire des pages, associations explicites par compte/ISIN, aperçu puis confirmation dans l’extension. Aucun identifiant bancaire ni accès à l’API privée de la banque.

Appliquer `supabase/migrations/20261116141044_boursosync.sql` **avant de déployer cette version du site**. Elle ajoute les fonctions de configuration et de synchronisation, leurs tables privées avec RLS et la sauvegarde concurrente `save_portfolio_checked`. Elle ne change aucun montant existant et ne crée aucun raccordement par défaut. Le schéma `financial_private` doit rester non exposé dans la Data API.

La nouvelle sauvegarde compare atomiquement le document précédent : contrairement à la V1, la dernière sauvegarde ne gagne plus silencieusement. En cas de conflit, recharger les données. Le brouillon de saisie est conservé mais doit être rechargé explicitement si des relevés ont changé. Tous les clients doivent utiliser cette nouvelle version pour bénéficier de la protection.

Tout se fait dans **l’extension** : connexion initiale au compte FinancIAl, lecture de la page BoursoBank, vérification puis confirmation. Aucun fichier à échanger ni panneau de configuration dans l’application. La déconnexion et la révocation de l’accès se font dans l’extension. Jeton dédié révocable valable 180 jours, empreinte seulement côté base ; captures temporaires de 30 minutes, sans synchronisation Chrome.

Les destinations sont reconnues par ISIN exact (ou alias de cotation connu) et enveloppe. Les cas ambigus ou sans ISIN se choisissent dans le popup. La capacité consulte un catalogue limité sans montants ni taux ; associations et montants sont enregistrés atomiquement après confirmation. Le mot de passe et la session Supabase temporaire ne sont jamais persistés.

Appliquer également la migration `*_remove_boursosync_cash.sql` : les espèces du PEA/CTO ne sont plus capturées ni acceptées à la synchronisation. Aucun montant existant n’est supprimé.

Appliquer ensuite `*_boursosync_extension_only.sql`. `npm run extension:prepare` génère `extension/project.json` avec l’URL, la clé publique et les alias ISIN uniquement ; cette préparation est automatique avant `dev` et `build`.

Tests des écritures : `npm run test:boursosync:db` utilise exclusivement un PostgreSQL Docker jetable **sans réseau ni données réelles**.

## Situation actuelle et historique mensuel

Le dashboard et les objectifs affichent les placements du dernier relevé détaillé disponible dans `portfolios.data.readings`, quelle que soit sa date. Le caractère projeté du point global ne masque pas les placements associés.

La courbe affiche les totaux mensuels figés en trait plein. Elle ajoute automatiquement un seul point **M+1 après le dernier mois figé**, en pointillés sous la légende **Projection**, au montant exact de **Patrimoine actuel** (sans rendement prévisionnel). Après décembre figé, ce point correspond à janvier de l’année suivante. Figer ce mois rend son montant définitif et décale le pointillé au mois suivant. Les anciennes projections stockées ne pilotent plus cette courbe ; ce point provisoire est calculé pour l’affichage uniquement, sans écriture en base. Les détails plus récents restent visibles dans le dashboard sans ajouter de point quotidien à la courbe. Les montants et les taux de marché sont relus au chargement de la page, après une connexion, une sauvegarde ou une synchronisation manuelle. Aucune actualisation périodique ni au retour sur la fenêtre : recharger la page pour reprendre les modifications faites ailleurs (extension BoursoBank, autre appareil).

## Calculs V1

### Portefeuille boursier

L’écran **Portefeuille boursier** regroupe toutes les lignes de catégorie **Actions** du dernier relevé détaillé, quelle que soit leur enveloppe, exactement comme la barre Actions du dashboard. Les filtres d’enveloppe (PEA, CTO, PEE et autres enveloppes présentes) et périodes (5J, 1M, 6M, **1 an par défaut**) pilotent la courbe, la carte thermique et le tableau. « 5J » reprend les cinq dernières séances communes disponibles, jusqu’à la dernière clôture connue, sans bougie du jour : la fenêtre n’est pas ancrée sur la date du jour, car une clôture n’est publiée qu’après la séance (et le week-end décale encore la dernière valeur). « 1M » et « 6M » sont eux aussi ancrés sur cette dernière clôture, afin de couvrir une durée complète et non une fenêtre tronquée par le décalage de publication. La courbe reprend le vert et le dégradé du dashboard. Cliquer une ligne ou une tuile affiche sa performance individuelle ; le bouton de retour restaure la vue globale. La surface des tuiles représente le montant actuel, leur couleur la performance de période.

Les six colonnes du tableau des lignes sont triables par clic sur leur en-tête : premier clic croissant, second décroissant, avec indicateur de sens et accès clavier. Les performances indisponibles restent en dernier. Le tri est conservé lors des changements d’enveloppe et de période, sans modifier les données ni les calculs.

WPEA et DCAM sont fusionnés sous **ETF Monde** dans le tableau et la carte thermique : montant et poids additionnés, performance pondérée par leurs montants. Le détail affiche la courbe combinée à partir des historiques distincts de ses membres. Le regroupement respecte le filtre d’enveloppe et ne modifie ni les relevés ni le calcul global ; une performance individuelle absente n’est pas remplacée par zéro dans le groupe.

La carte thermique utilise sa largeur réelle et ajuste sa hauteur pour conserver des tuiles lisibles. Les noms, tickers, performances et montants ne sont plus comprimés ou tronqués. Sur mobile, pour les très petites positions ou si le texte ne tient toujours pas, une grille à hauteur automatique remplace les surfaces proportionnelles ; la légende l’indique et les poids restent affichés en pourcentage.

Le calcul est une **moyenne des performances cumulées pondérée par les montants actuels**, sans rééquilibrage ni composition des rendements quotidiens. La courbe ne représente ni les gains réels, ni les apports/retraits, ni l’historique des montants.

Sur **1 an**, le taux affiché reprend les taux et le périmètre du dashboard via `annualStockPerformance` (taux de marché, manuels et replis compris), avec l’exception explicite CGI décrite ci-dessous. La courbe utilise `calculateReturn`, comme le synchroniseur : cible = dernière clôture de chaque titre moins **365 jours**, puis première clôture disponible dans les sept jours suivants, sans bougie du jour. Elle ne déplace pas les références initiales vers la première date commune. Si les dates finales diffèrent, la dernière clôture connue de chaque titre est conservée, sans interpolation. La courbe ne s’affiche que si les historiques (ou la simulation explicite CGI) permettent de reconstruire le taux pour **toutes** les lignes. Une autre ligne manuelle ou un historique incomplet peut donc laisser le taux annuel visible sans courbe complète. La couverture et les motifs sont affichés.

**CGI dans le PEE — simulation explicite au taux saisi** : en l’absence d’historique, cette ligne utilise un indice théorique quotidien `100 × (1 + taux)^(jours / 365)`, où le taux annuel est celui saisi pour CGI dans l’onglet de saisie. L’indice reproduit exactement ce taux sur 365 jours, avec une croissance quotidienne constante. Sur 1M et 6M, le taux est calculé sur la durée correspondante, et non appliqué intégralement à chaque période. L’indice s’arrête à la dernière date récente disponible dans les historiques chargés, ou à la veille UTC si aucun historique récent n’existe. Cette simulation est incluse dans les courbes PEE et Tous, avec les poids actuels. Elle est signalée par la mention concise « CGI · Simulation à X % par an — aucun historique disponible », la tuile CGI et le tableau. Elle ne s’applique qu’à une ligne Actions nommée CGI (ou contenant le mot CGI) dans le PEE, et jamais à des cours réels existants. L’indice reste en mémoire : aucune écriture Supabase, aucun cours fictif stocké, aucun taux du relevé ou du dashboard modifié. Modifier le taux de CGI dans l’onglet de saisie met donc immédiatement à jour cette simulation. Ce n’est ni une performance observée, ni une garantie de rendement.

Sur les autres périodes, les dates communes sont utilisées sans interpolation. Les lignes sans cotation, à montant nul, avec clôture ancienne de plus de sept jours, historique insuffisant ou interruption de plus de sept jours sont exclues et les poids restants renormalisés. Ces performances partielles ne doivent pas être comparées au taux annuel de toute la poche.

Les cours sont lus en pagination depuis `market_prices`, uniquement après connexion et avec les droits existants ; aucune écriture des relevés ni requête Yahoo depuis le navigateur. Les historiques sont relus automatiquement toutes les cinq minutes, au retour sur la fenêtre et après la synchronisation manuelle depuis l’en-tête commun. La synthèse affiche uniquement le montant détenu et le nombre de placements. Les rendements restent en devises de cotation, sans conversion EUR. Les approximations sont signalées. JEQP suit la cotation EUR de Xetra (même ISIN). Aucun dividende n’est ajouté aux cours ajustés.

### Estimations du dashboard

- Gain annuel estimé = capital détaillé × rendement global affiché / 100, avec le rendement arrondi à deux décimales : `9,54 % × capital` correspond donc au gain affiché. Mensuel = annuel / 12. L’écart avec la somme exacte des taux reste de quelques euros, masqué par l’arrondi à l’euro des tuiles.
- Les taux Actions et SCPI sont calculés depuis les placements détaillés. **JEQP est inclus** dans la moyenne pondérée Actions. Seuls les taux portés par chaque placement font foi : performance de marché, taux Louve pour les SCPI, ou taux saisi manuellement.
- ETF Monde : moyenne pondérée des performances WPEA/DCAM par leurs montants, pas moyenne simple.
- Rendement global = taux pondéré des montants × taux annuels / capital détaillé, affiché avec deux décimales.
- Total en tête = somme des derniers montants détaillés disponibles, indépendamment des totaux mensuels ; répartitions et estimations utilisent ces mêmes placements et les derniers taux de marché disponibles.
- Progression en cours = total actuel − dernier point mensuel réel validé de la courbe, sans utiliser les projections. Les apports/retraits ne sont pas isolés : ce n’est pas une performance financière nette des flux.
- Le point **Projection** de la courbe ne devient jamais réel automatiquement : utiliser **Figer** pour capturer le mois. La projection M+1 est ensuite recréée pour le mois suivant.

## Rendements automatiques sur 365 jours

### Synchronisation manuelle depuis l’application

L’en-tête commun aux trois vues affiche **Montants au JJ/MM/AAAA** et **↻ Synchroniser les rendements**, sans date de rendement. La date concerne uniquement le portefeuille enregistré : synchroniser les cours ne modifie ni les montants ni cette date.

Appliquer `supabase/migrations/20261117091351_manual_market_sync.sql`, puis déployer l’Edge Function `supabase/functions/sync-market/index.ts` avec son `deno.json`, ses dépendances relatives et **la vérification JWT activée**. La fonction utilise les variables serveur Supabase intégrées ; aucun nouveau secret GitHub ni secret dans le navigateur n’est nécessaire. Le schéma `financial_private` doit rester non exposé.

Le bouton appelle directement Supabase. La session et les droits du propriétaire sont vérifiés côté serveur ; un verrou atomique limite les lancements manuels à un toutes les deux minutes, tous appareils confondus. Le synchroniseur et le cron Supabase partagent l’adaptateur Yahoo, le calcul et les validations SQL. Les dernières valeurs valides sont conservées en cas d’échec, avec un bilan partiel. Les chiffres et les historiques boursiers sont relus après l’opération. Le lancement manuel n’envoie pas de notification Push.

Les instruments sont interrogés **un par un**, avec une pause de 400 ms : un burst depuis l’IP d’egress partagée des Edge Functions se fait refuser par Yahoo. L’adaptateur envoie aussi un agent explicite et neutre (`FinanceSync/1.0`) : Yahoo répond **HTTP 429** aux agents vides, à `curl` et à `Deno/2.x` (le runtime des Edge Functions), alors qu’il accepte `node`. Sans cet agent, les appels échouaient systématiquement en 429.

Un refus Yahoo **HTTP 429** reste possible depuis Supabase : le bouton ne contourne pas les quotas du fournisseur. Chaque refus de débit est réessayé **une seule fois** après 1,2 s, sans parallélisme ; un refus persistant interrompt le reste du lot, compté `rate_limited` sans nouvelle requête. Le bilan reste partiel si des instruments ont déjà abouti. Les échecs manuels ne sont pas enregistrés dans les statuts de marché : le bilan reste en mémoire et disparaît au rafraîchissement. Les erreurs persistées par les anciennes versions du bouton sont ignorées à la lecture, sans masquer celles du cron ni les alertes de cours anciens. Le bilan d’échec utilise l’encadré rouge à puce commun aux alertes. Le symbole vert tourne pendant l’opération, sauf préférence système pour réduire les animations. Les logs serveur ne contiennent que les symboles et codes d’erreur maîtrisés.

Tests sans données réelles : `npm test`, `npm run test:market-sync:db` (PostgreSQL Docker jetable sans réseau) et vérification Deno de l’Edge Function.

### Source et méthode

Le fournisseur initial est **Yahoo Finance**, via son endpoint chart non officiel. L'adaptateur est isolé (`scripts/lib/yahoo.ts` pour le script local, une copie dans les Edge Functions) pour permettre un remplacement par une API contractuelle. Yahoo peut changer son accès ou appliquer des quotas : ce service n'est pas garanti. Vérifier ses conditions pour l'usage personnel.

Les références sont rattachées aux ISIN BoursoBank (vérification des 13 novembre et 14 décembre 2026). La saisie accepte un ISIN, le symbole Yahoo ou le code de cotation du registre :

| ISIN | Placement | Référence suivie |
|---|---|---|
| IE0002XZSHO1 | iShares MSCI World Swap PEA | WPEA.PA · EUR |
| FR001400U5Q4 | Amundi PEA Monde | DCAM.PA · EUR |
| FR0013412038 | Amundi PEA MSCI Europe | PCEU.PA · EUR |
| FR0013412020 | Amundi PEA Émergent | PAEEM.PA · EUR |
| FR0013412012 | Amundi PEA Asie Émergente | PAASI.PA · EUR |
| IE000U9J8HX9 | JPM Nasdaq Equity Premium Income UCITS USD Dist | JEQP.DE · EUR, Xetra |
| IE00BDBRDM35 | iShares Core Global Aggregate Bond EUR Hedged Acc | AGGH.MI · EUR, même part cotée à Milan |
| GB00BLD4ZL17 | CoinShares Bitcoin ETP | **Approximation : BTC-EUR**, bitcoin spot en euros |
| FR0013416716 | Amundi Physical Gold ETC C | GLDA.DE · EUR, Xetra, même part cotée à Paris et Milan |
| FRSGE001BQW9 | GOLD/SGE OPEN, Société Générale (ancien, archives) | **Approximation : SGLD.MI**, Invesco Physical Gold ETC coté en euros |

L'ISIN JEQP **IE000U9J8HX9** est confirmé par [JPMorgan](https://am.jpmorgan.com/ch/en/asset-management/per/products/jpm-nasdaq-equity-premium-income-active-ucits-etf-usd-dist-ie000u9j8hx9). La référence suivie est **JEQP.DE (Xetra, EUR)**, devise des ordres exécutés chez Trade Republic sur LS Exchange : même part, mêmes cours en euros à l'écart de spread près. Le même ISIN est aussi coté en USD (`JEPQ.L`, `JEPQ.MI`, `JEPQ.S`) ; ces cotations ne sont ni lues ni synchronisées. Au 13 novembre 2026, la fenêtre 365 jours donne +13,35 %, en ligne avec le +14,03 % EUR publié par justETF. Les relevés enregistrés portent l'ISIN, jamais un code de place, et aucun cours n'est réattribué d'une cotation à l'autre. Migrations : `20261114094306_jeqp_xetra_eur.sql` (bascule) puis `20261114095504_remove_jeqp_london.sql` (suppression des cours et relevés résiduels). Sans synchronisation, le taux du relevé est conservé avec un avertissement.

Au 13 novembre 2026, Yahoo ne renvoie qu'une séance pour BITC.PA et BITC-XAMS.AS, moins d'un an pour BITC.AS ; les autres cotations EUR testées ne permettent pas non plus le calcul annuel. **BTC-EUR est donc la référence de calcul explicitement choisie**, hors frais, suivi et horaires de CoinShares. GOLD/SGE n'est pas couvert : **SGLD.MI (ISIN IE00B579F325)** fournit deux ans de clôtures d'un ETC adossé à l'or physique, coté en euros. Il ne reproduit pas les frais et mécanismes du produit Société Générale. Aucun cours USD n'est utilisé comme s'il s'agissait d'un rendement EUR.

Depuis le 14 décembre 2026, l'or détenu est l'ETC **Amundi Physical Gold ETC C (FR0013416716)**, suivi **directement** en euros via **GLDA.DE (Xetra)** : même part que les cotations Paris et Milan, deux ans de clôtures EUR et aucun trou de cotation. Yahoo ne renvoie plus de cotation Paris valide (`GOLD.PA` s'arrête en octobre 2023) et la cotation Amsterdam du même ISIN est en dollars : aucune des deux n'est utilisée. L'ETC étant couvert par Yahoo, la ligne n'a **ni référence alternative ni mention Approximation**. Migration : `20261214094500_amundi_gold_etc.sql`, qui ajoute GLDA.DE au registre sans rien réattribuer.

Les identités des placements restent distinctes des sources : `GB00BLD4ZL17 → BITC.PA → BTC-EUR`, `FRSGE001BQW9 → SGLD.MI` (ancien relevé uniquement) et `FR0013416716 → GLDA.DE` sans référence alternative. En base, `reference_symbol` et `reference_note` décrivent explicitement ce lien ; les instruments redirigés sont inactifs pour la synchronisation directe. L'écran **Saisie** affiche une mention **Approximation** même lorsque les cours sont à jour ; le dashboard n'affiche que les alertes opérationnelles (panne, données absentes ou anciennes). Il s'agit de performances des références, pas de performances exactes des produits détenus. Pas de bascule automatique future vers une autre source : le choix reste explicite. Si la référence échoue, sa dernière valeur valide est conservée avec avertissement ; avant la première synchronisation, le taux du relevé sert de repli. La ligne GOLD/SGE reste au registre, inactive, pour que les relevés archivés qui la portent restent valides : elle peut être supprimée du registre seulement si ces archives sont modifiées, ce qui n'est jamais fait.

**Migration des références** : `supabase/migrations/20261113103811_correct_instrument_references.sql`. Elle ajoute les ISIN et références alternatives, désactive GLD sans supprimer son historique, conserve BTC-EUR comme source spot et corrige les codes du dernier relevé détaillé. La ligne « Obligations » sans code reçoit IE00BDBRDM35 et passe en mode **marché**, comme les lignes déjà identifiées AGGH. Aucun montant, taux enregistré, enveloppe ou ancien relevé n'est modifié. Les anciens codes restent lisibles dans les archives ; GLD n'est plus utilisé pour le calcul courant. Pour une nouvelle installation, appliquer cette migration avec le nouveau registre : l'ancien synchroniseur ne peut plus écrire GLD après sa désactivation. Une synchronisation doit ensuite alimenter AGGH.MI et SGLD.MI ; son exécution n'est pas déclenchée par la migration.

La synchronisation récupère deux ans de clôtures et utilise `adjusted_close`, ajusté des divisions et distributions selon Yahoo. Performance = `(clôture ajustée finale / clôture ajustée initiale − 1) × 100`, sans ajout de dividende manuel. Il s'agit d'une approximation de rendement total, distributions réinvesties, dépendante de la qualité fournisseur, pas d'un revenu encaissé ni d'une prévision.

- Fin : dernière clôture d'un jour strictement antérieur au jour UTC courant (exclusion des bougies intraday).
- Début : premier jour coté à partir de **la date de fin moins 365 jours**, au maximum 7 jours après la cible. Pas d'annualisation artificielle si l'historique est insuffisant.
- Un cours de clôture vieux de plus de 7 jours bloque le calcul.
- Devise vérifiée pour chaque instrument. JEQP et l'ETC or Amundi sont suivis en **EUR** via Xetra ; ne pas remplacer JEQP par le JEPQ américain, ni l'or par une cotation en dollars. Les pourcentages sont en devise de cotation : **pas de conversion de performance en EUR**, et pas d'effet de change ajouté au portefeuille. Les montants restent ceux saisis en euros.

### Tables et sécurité

`supabase/migrations/001_market.sql` crée les tables de marché, à appliquer après `supabase/schema.sql` :

| Table | Rôle |
|---|---|
| `market_instruments` | Registre des produits, ISIN, cotations, devises et disponibilité ; anciens proxies désactivés |
| `market_prices` | Clôtures brutes et ajustées par date, source Yahoo |
| `market_returns` | Dernière performance valide, dates et prix de référence, méthode et date de récupération |
| `market_sync_status` | Dernière tentative et erreur éventuelle |
| `market_sync_secrets` | Empreinte du jeton du script local `market:sync`, inaccessible aux clients |

Le navigateur authentifié propriétaire peut lire les données de marché mais pas les écrire. Les écritures de marché passent par les Edge Functions (bouton manuel et cron). Le script local optionnel `market:sync` utilise la RPC `sync_market_instrument` avec un jeton spécifique : elle ne peut modifier **que les données de marché**, jamais les comptes ni le document portefeuille. Aucune clé `service_role` nécessaire. Les prix sont contrôlés et la performance est recalculée en SQL.

Les fonctions privilégiées sont isolées dans le schéma non exposé `financial_private`. La fonction REST publique de synchronisation est un wrapper `SECURITY INVOKER` ; l'implémentation privée vérifie le jeton. Les privilèges implicites de Supabase sont révoqués avant les autorisations explicites, notamment `TRUNCATE`, et le trigger système `rls_auto_enable` n'est pas exécutable depuis l'API. Les deux tables d'administration (`portfolio_owner`, `market_sync_secrets`) n'ont volontairement aucune politique client : accès refusé par défaut, même après connexion.

### Synchronisation quotidienne avec Supabase Cron

La migration `20261117150121_scheduled_market_sync.sql` installe `pg_cron`, `pg_net`,
un jeton dédié dans Vault et un job **initialement inactif**. L’Edge Function
`supabase/functions/daily-market-sync/index.ts` assure le traitement quotidien :
cours, comparatif et Web Push. Le bouton manuel conserve son endpoint et son authentification.

Le traitement quotidien est hébergé dans Supabase, sans runner GitHub ni ordinateur
allumé. GitHub Actions ne sert qu’aux vérifications et au déploiement de la PWA.

**Rotation des clés VAPID :** après un changement de paire, désactiver puis
réactiver les notifications sur chaque appareil pour remplacer les abonnements liés
à l’ancienne clé. Les erreurs Push pendant cette transition ne remettent pas en
cause la synchronisation des cours. Ne jamais committer la clé privée.

Installation sur un nouveau projet :

1. Déployer `daily-market-sync` avec son `deno.json`, son lockfile et toutes ses
   dépendances relatives. `verify_jwt = false` est nécessaire **uniquement pour
   ce nouvel endpoint** : il vérifie lui-même une capacité aléatoire de 256 bits
   via une RPC réservée au serveur. Ne pas changer `sync-market` (JWT activé).
2. Dans Supabase → Edge Functions → Secrets, configurer `VAPID_PUBLIC_KEY`
   (même valeur que `NEXT_PUBLIC_VAPID_PUBLIC_KEY` du build), `VAPID_SUBJECT`
   et `VAPID_PRIVATE_KEY` (la paire doit correspondre).
   Les clés serveur Supabase intégrées suffisent : aucun jeton marché/Push GitHub
   n’est nécessaire au nouveau traitement.
3. Sur un nouveau projet uniquement, enregistrer l’URL HTTPS dans Vault :
   `select vault.create_secret('https://<project-ref>.supabase.co', 'daily_market_sync_url');`.
   Le jeton `daily_market_sync_token` est généré par la migration, sans être affiché.
4. Vérifier les contrôles sans écriture persistante avec
   `tests/sql/daily-market-cron.sql`. Puis lancer un vrai passage avec
   `select financial_private.invoke_daily_market_sync();` depuis SQL Editor.
   **Ce passage met à jour les cours/comparatifs et peut envoyer un Push réel.**
5. Vérifier le résultat dans les logs Edge et
   `financial_private.daily_market_sync_runs` (statut `succeeded`, compteurs,
   erreur Push). L’historique Cron indique seulement que la requête HTTP a été
   mise en file ; il ne prouve pas la réussite de l’Edge Function.
   La réponse HTTP est aussi consultable dans `net._http_response` via l’identifiant
   retourné par le déclenchement.
6. Après vérification, activer `daily-market-sync` dans Integrations → Cron.
   Le workflow `deploy.yml` ne fait que tester et déployer la PWA.

La migration `20261127101439_twice_daily_market_sync.sql` ajoute un second passage :
le job utilise `0,30 7,8,12,13 * * *` en UTC et ne déclenche l’appel qu’à **09:30 et
14:00 à Paris**, été comme hiver, week-ends compris. Elle conserve l’état actif/inactif
du job existant. Un verrou atomique de cinq minutes empêche deux traitements
concurrents ; un créneau déjà réussi (avant ou à partir de 14:00) n’est pas rejoué,
mais la réussite du matin ne bloque pas le passage de 14:00.
Les échecs et résultats partiels peuvent être relancés. Le traitement
Yahoo est séquentiel, espacé, borné à 65 secondes ; un 429 est retenté une seule
fois puis interrompt les appels restants. Les dernières valeurs valides sont
conservées. Un échec Push ne supprime pas les cours mais rend le résultat partiel.
Les journaux ne contiennent ni jeton, ni abonnement, ni portefeuille.

Les métadonnées d’exécution sont conservées dans le schéma privé. Surveiller leur
croissance ainsi que `cron.job_run_details`. Ne jamais exposer `financial_private`
ni Vault dans la Data API. `pg_net` place temporairement le jeton dédié dans sa
file HTTP : seuls des administrateurs de confiance doivent avoir accès aux rôles SQL.

### Comportement dans l'application

Le dashboard lit les dernières performances depuis Supabase, au chargement puis toutes les cinq minutes, sans reconstruire le site. Un bouton relit les données stockées : il ne déclenche pas l'appel Yahoo. Chaque placement a un mode manuel ou marché et un regroupement facultatif dans Saisie. Le taux de marché est en lecture seule ; repasser en manuel permet un remplacement explicite.

Les taux automatiques du dashboard sont superposés à l'estimation courante, **sans réécriture des anciens relevés**. Lorsqu'un relevé nouveau ou explicitement modifié est enregistré, son taux connu et sa date de marché sont figés dans le relevé. Une modification des objectifs ne réactualise pas les anciens relevés. Une panne conserve la dernière performance valide et affiche un avertissement ; avant la première synchronisation, le taux du relevé sert de repli.

### Script local (optionnel)

```bash
npm run market:check
```

`market:check` interroge Yahoo en lecture seule, sans rien écrire. Le traitement de production est celui du cron Supabase ; le script `market:sync` reste un outil local de secours. Pour une écriture locale, créer un fichier privé `.env.market` contenant `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` et `MARKET_SYNC_TOKEN`, puis exécuter `npm run market:sync`. Les fichiers `.env*` sont ignorés par Git. Les journaux ne contiennent que des cotations publiques et performances, pas les positions ou secrets.

## Variation quotidienne et notifications Web Push

Après chaque job, la carte **Rendement global annualisé** peut afficher `9,52 % → 9,68 %`, puis `↗ +0,16 point`, « Variation aujourd’hui » (baisse en rouge, stabilité neutre). La référence est **la dernière observation enregistrée avant minuit, heure de Paris** ; elle reste fixe pour tous les jobs de la journée, quelle que soit leur fréquence. Au premier job du jour suivant, la dernière observation de la journée précédente devient la nouvelle référence. Si des jours sont sautés, la dernière observation disponible reste utilisée, avec sa date exacte dans l’infobulle. Un comparatif ancien affiche sa date plutôt qu’« aujourd’hui ».

C’est la variation quotidienne de l’**estimation annuelle pondérée**, pas un gain encaissé ni une performance intrajournalière du capital : la source Yahoo reste fondée sur les clôtures des jours précédents. La carte utilise le dernier relevé **réel** détaillé, jamais une projection. Après une modification des montants (extension ou saisie), les deux côtés du comparatif sont recalculés avec les **mêmes montants actuels et taux manuels actuels** : seul le marché varie. Le chiffre à droite reste ainsi celui du rendement global. Une référence absente ou ne couvrant pas un nouveau placement automatique masque le comparatif plutôt que d’inventer un taux historique.

La migration `*_reweight_daily_comparison.sql` conserve les taux de marché par instrument lors des enregistrements du job, avec leur date de capture ; la référence est figée jusqu’au changement de journée à Paris. Aucun cours actuel n’est rétrodaté : lors de la mise à niveau, un ancien comparatif incompatible reste masqué jusqu’à disponibilité d’une vraie référence. Les anciennes notifications déjà livrées restent les observations du job à leur date, sans recalcul rétroactif.

À l’initialisation, aucune variation n’est inventée : la première mesure sert à amorcer la référence pour la journée suivante. La carte affiche **Référence quotidienne en cours d’initialisation**, et aucune notification n’est envoyée sans référence antérieure.

### Configuration (une fois)

1. Exécuter `supabase/migrations/20261113085126_push_sync_impact.sql`, puis `supabase/migrations/20261113094822_daily_return_reference.sql`, puis `supabase/migrations/20261114120000_latest_actual_reading.sql` dans le SQL Editor, après les schémas précédents. La dernière aligne la base de comparaison du job sur le dernier relevé **réel** détaillé, comme la carte : une projection future ne doit ni fournir le taux comparé, ni déclencher l'avertissement de placements modifiés. Elles ajoutent les abonnements, le comparatif quotidien et la RPC `push_sync`. Les clients ne peuvent gérer que leurs abonnements et lire leur comparatif ; seul le jeton du job peut écrire un comparatif. Le schéma `financial_private` doit rester **non exposé** dans les paramètres Data API. Lors de la mise à niveau, l’ancienne dernière mesure est conservée pour amorcer la prochaine journée ; l’ancien delta par job n’est pas présenté comme une variation quotidienne.
2. Le cron Supabase utilise une RPC réservée à l’Edge Function serveur ; il n’a
   besoin d’aucun `PUSH_SYNC_TOKEN`. Ce jeton n’est nécessaire que pour conserver
   des exécutions locales du script Node : le générer distinct du jeton marché, le
   garder dans `.env.market` comme `PUSH_SYNC_TOKEN`, puis enregistrer son empreinte :

```sql
insert into financial_private.push_sync_secrets(singleton, token_sha256)
values(true, encode(sha256(convert_to('TON_NOUVEAU_JETON', 'UTF8')), 'hex'))
on conflict(singleton) do update set token_sha256 = excluded.token_sha256;
```

Le traitement quotidien Supabase exige sa configuration VAPID avant toute
synchronisation pour ne pas terminer silencieusement sans Push. Sans
`PUSH_SYNC_TOKEN`, le script local synchronise seulement le marché.
`market:check` ne lit ni n’écrit les données privées.

3. Pour une première installation, générer une paire VAPID avec
   `npx web-push generate-vapid-keys`, sans afficher la clé privée dans des logs
   partagés ni la committer. Configurer :

| Type | Nom | Valeur |
|---|---|---|
| Variable GitHub | `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Clé VAPID publique pour le build de la PWA |
| Secret Supabase | `VAPID_PUBLIC_KEY` | Même clé publique pour l’envoi |
| Secret Supabase | `VAPID_PRIVATE_KEY` | Clé VAPID privée, jamais `NEXT_PUBLIC_*` |
| Secret Supabase | `VAPID_SUBJECT` | Contact réel, par exemple `mailto:toi@ton-domaine.fr` |

Pour le développement, mettre seulement la clé publique dans `.env.local`. Les secrets d'envoi peuvent être placés dans `.env.market` (ignoré par Git), jamais dans les variables publiques. Les exécutions locales sont silencieuses par défaut ; `PUSH_NOTIFICATIONS_ENABLED=true` autorise explicitement un test d’envoi. Dans l’Edge Function quotidienne, cette variable vaut `true` à chaque passage ; le service worker limite l’alerte à une par jour. Garder la paire VAPID stable ; après rotation, désactiver puis réactiver les abonnements sur chaque appareil.

4. Redéployer la PWA pour intégrer la clé publique. Se connecter, puis cliquer **Activer les notifications** sur chaque appareil. Android/ordinateur : navigateur compatible ; iPhone/iPad : iOS/iPadOS 16.4+ et PWA ajoutée à l'écran d'accueil. L'autorisation n'est demandée qu'après ce clic. La désactivation ne concerne que l'appareil courant.
5. Déclencher `select financial_private.invoke_daily_market_sync();` dans
   Supabase SQL Editor pour initialiser le comparatif. À chaque passage avec une
   référence disponible, la notification ressemble à
   `🟢 9,52 % → 9,68 % ↗ / +0,16 point`, utilisant la référence quotidienne de la
   carte. Elle est aussi envoyée si le rendement est inchangé :
   `⚪ 9,54 % → 9,54 % → / 0 point`. Appliquer la migration
   `20261116093305_notify_unchanged_returns.sql` pour activer ce comportement.
   Les notifications système ne permettent pas de forcer la couleur du texte :
   pastilles et flèches remplacent le vert/rouge de la carte. Au clic, la PWA est
   ouverte au bon sous-chemin GitHub Pages : la fenêtre déjà ouverte revient au
   premier plan, et si le navigateur refuse ce retour (certaines versions
   d’Android), l’application est rouverte dans une nouvelle fenêtre au lieu de ne
   rien faire.

### Comportement et confidentialité

- Au plus **une alerte par appareil et par jour**, décidée par le service worker :
  le premier Push de la journée (heure de Paris) s’affiche avec son, les suivants
  remplacent silencieusement la même notification. Une journée déjà réussie n’est
  pas rejouée ; une relance après un échec/une synchronisation partielle peut
  renvoyer un Push avec un nouvel identifiant d’exécution.
- Les erreurs de marché conservent les derniers taux valides. Un comparatif
  envoyé après un échec porte la mention **Synchronisation partielle**. Une erreur
  Push ne supprime pas les cours mais rend le job partiel, visible dans les
  métadonnées d’exécution Supabase et sa réponse HTTP 503.
- Les abonnements expirés (`404/410`) sont supprimés. Les autres erreurs ne sont pas retentées automatiquement. Un résultat déjà enregistré n'est pas renvoyé lors d'un nouvel essai du même run (priorité à l'absence de doublons plutôt qu'à une livraison garantie).
- La RPC du cron est réservée au rôle serveur de l’Edge Function ; le jeton
  d’appel du cron est stocké dans Vault. Les clés serveur restent dans Supabase,
  jamais dans la PWA ou GitHub Actions. La RPC ne modifie pas le portefeuille :
  elle fournit seulement les pondérations/taux nécessaires et les abonnements
  du propriétaire concerné. Le script Node local conserve son jeton dédié,
  vérifié par empreinte. Aucune de ces données n’est journalisée. Seuls les
  fournisseurs Push autorisés (Google, Mozilla, Apple, Windows) sont contactés.
- La notification affiche les **taux globaux sur l'écran verrouillé**, jamais les montants ni les positions. Le contenu est chiffré par Web Push. L'abonnement reste actif après déconnexion : sur un appareil partagé, **désactiver les notifications avant de se déconnecter**.
- Le comparatif est conservé dans Supabase, pas dans le navigateur. L'application relit le marché/comparatif toutes les cinq minutes et au retour sur la fenêtre.

Tests SQL : après le bootstrap et les schémas dans un PostgreSQL 17 **jetable**, exécuter les migrations Push et référence quotidienne, puis `tests/sql/push-security.sql` et `tests/sql/daily-reference.sql`. Ils couvrent RLS, jeton invalide, poids sans montants, version du portefeuille, doublons, nettoyage, initialisation, jobs successifs, retour à zéro, objectifs et placements modifiés, journées sautées et minuit à Paris. Ne jamais exécuter le bootstrap sur Supabase réel.

## Déployer sur GitHub Pages

1. Dans Settings → Pages, choisir **GitHub Actions** comme source. La disponibilité pour un dépôt privé dépend de ton offre GitHub.
2. Dans Settings → Secrets and variables → Actions → **Variables**, créer `NEXT_PUBLIC_SUPABASE_URL` et `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
3. Pousser sur `main` : `.github/workflows/deploy.yml` installe, vérifie les types, teste, exporte et déploie `out/`.

Le workflow sépare `build` (tests, export et upload) et `deploy` (publication).
L’identifiant renvoyé par `upload-pages-artifact` est transmis directement à l’API
Pages avec le jeton OIDC du job, via `scripts/deploy-pages.cjs`. Cela évite la
recherche par nom dans l’index d’archives, affectée par un retard de visibilité
([actions/deploy-pages#451](https://github.com/actions/deploy-pages/issues/451)).
La publication attend le statut de réussite, avec délai maximal de 10 minutes
et annulation en cas de dépassement ; un échec réel reste bloquant.
Si seule la publication échoue, relancer **uniquement le job `deploy`** :
ne pas réenvoyer l’archive avec « Re-run all jobs ». L’archive est conservée un
jour ; après expiration, lancer un nouveau workflow avec **Run workflow**.
Un nouveau push n’interrompt pas une publication déjà en cours.

Le chemin `/NOM_DU_REPO` est calculé par l’Action ; les dépôts `*.github.io` utilisent la racine. Pour un domaine personnalisé, adapter `NEXT_PUBLIC_BASE_PATH` dans le workflow. Authentification par mot de passe : aucun callback serveur. Pas de Route Handlers, Server Actions ou dépendance à un runtime Node en production. Les données sont chargées depuis Supabase après connexion, pas pendant la compilation. La clé publique est visible par conception : la protection repose sur RLS.

## Vérifications

```bash
npm run typecheck
npm test
npm run build
```

`out/` contient le site déployable. Pour vérifier localement le sous-chemin GitHub Pages : `NEXT_PUBLIC_BASE_PATH=/FinancIAl npm run build`.

Le schéma SQL et les politiques RLS doivent également être testés sur ton projet réel : connecté comme propriétaire, créer/lire/modifier un relevé ; déconnecté ou avec un autre compte, aucune lecture/écriture ne doit être autorisée. Le déploiement réel nécessite ta configuration Supabase/GitHub et n’est pas exécuté automatiquement depuis ce dépôt.

Tests SQL reproductibles dans un PostgreSQL 17 jetable uniquement : exécuter successivement `tests/sql/bootstrap.sql`, `supabase/schema.sql`, `supabase/migrations/001_market.sql`, puis `tests/sql/market-security.sql`. Après les migrations `20261114094306_jeqp_xetra_eur.sql` et `20261114095504_remove_jeqp_london.sql`, exécuter aussi `tests/sql/jeqp-xetra.sql` (bascule, suppression des cours résiduels, réécriture des relevés, ISIN unique, idempotence). Le bootstrap simule les rôles Supabase ; **ne jamais l'exécuter sur le projet réel**. Ces tests couvrent le jeton invalide, les droits limités, le propriétaire/non-propriétaire, le recalcul serveur et la conservation du dernier résultat après échec.
## Portefeuille SCPI et import Louve Invest

L’onglet **Portefeuille SCPI** partage les positions de « Saisie des données » et
de la vue d’ensemble. Il distingue prix de souscription, coût investi et valeur
de retrait indicative. Les revenus affichés sont théoriques, calculés avec les
taux N−1 en priorité (ou le taux de la fiche générale Louve en repli, signalé sans
année supposée), et non les loyers réellement encaissés. Les libellés FinancIAl
existants sont conservés ; l’identifiant Louve sert d’association pour éviter les doublons.

Pour actualiser le portefeuille, demander à OpenCode **« Utilise le skill
import-scpi »**. Le skill versionné dans `.agents/skills/import-scpi/SKILL.md`
collecte le portefeuille, toutes les transactions (externes incluses) et les
fiches SCPI avec le MCP Louve. Il prépare un fichier validé, puis un aperçu dans
l’application. L’écriture nécessite confirmation ; il ne modifie jamais Louve.
La configuration du MCP est dans `opencode.json` ; après clonage, autoriser Louve
dans `/mcps`. Les jetons OAuth ne font pas partie du dépôt.

L’application stocke les instantanés, fiches et transactions dans la section
`scpi` du document JSONB `portfolios.data` : les RLS et la sauvegarde atomique
`save_portfolio_checked` existantes s’appliquent, sans nouvelle migration ni clé
de service. Les autres actifs et les relevés passés ne sont pas remplacés.
Une seule colonne **Source** après Montant et Taux annuel pilote les deux valeurs
SCPI : **Louve Invest** ou **Manuel**. Le mode manuel conserve montant et taux aux
imports suivants ; repasser sur Louve rétablit les deux valeurs du dernier import.
Les anciennes sources mixtes sont traitées comme manuelles, sans perte de valeur.

La courbe unique verte remonte aux premières transactions disponibles. Elle utilise
les valorisations des relevés SCPI détaillés et instantanés enregistrés quand elles
existent, sinon les versements nets historiques (achats moins ventes exécutées,
opérations externes incluses). L’infobulle affiche uniquement la date et le montant.
Les opérations en cours ne sont pas anticipées, aucune valorisation historique
n’est inventée. Les répartitions sans date publiée le signalent ; les
expositions absentes restent « Non renseignée ». Actualisation manuelle conseillée
tous les six mois, ou après une opération importante.
