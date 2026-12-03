---
name: Import portefeuille BoursoBank
description: Mettre à jour les montants du PEA et du CTO dans FinancIAl à partir de deux captures d'écran Boursorama, sans importer les cours, PRU ou plus-values, et sans étape de confirmation.
---

## Objectif et périmètre

Mettre à jour les **montants** des placements PEA et CTO dans FinancIAl, à partir de deux captures d'écran Boursorama fournies par l'utilisateur (écran « Comptes » → positions d'un PEA et d'un CTO). Une invocation traite les deux captures ensemble, avec un seul enregistrement et un seul récapitulatif final.

- Source : les captures jointes à la conversation, exclusivement. Ne jamais se connecter à BoursoBank, n'appeler aucune API bancaire, ne pas utiliser l'extension Boursosync ni le MCP `browse`.
- Destination : `public.portfolios.data.readings[].positions[].amount`, par l'intermédiaire de l'application (éditeur), qui sauvegarde atomiquement via `save_portfolio_checked`. Aucun SQL direct, aucune clé de service, aucun contournement de la sauvegarde.
- Déclenchement manuel uniquement, sans automatisation planifiée.
- L'appel du skill avec les deux captures vaut instruction d'import : appliquer directement les montants, sans étape de confirmation supplémentaire. Les écarts, ambiguïtés et lignes hors périmètre sont signalés dans le compte rendu final.
- La base Supabase est partagée entre développement et production : l'écriture est donc une écriture réelle.

Le seul champ modifié est le **montant**. Ne jamais importer dans FinancIAl le cours, la variation du jour, les +/- latentes, le PRU ni la quantité : ces valeurs ne sont pas modélisées, et une variation journalière ou une latente n'est pas un taux annuel.

L'enveloppe **CTO de FinancIAl n'est pas exclusivement BoursoBank** : certains supports sont détenus chez un autre courtier et saisis à la main. Ils ne figurent jamais dans les captures Bourso : ils sont hors périmètre, restent intacts, et ne doivent pas être signalés comme anomalies.

Cas connu : le **JPM Nasdaq Equity Premium Income (JEQP, IE000U9J8HX9)** est détenu sur le CTO **Trade Republic**, saisi manuellement. Son absence des captures Bourso est normale.

## 1. Lire les captures

Pour chaque capture (PEA et CTO), relever :

1. **L'en-tête** : le total affiché du compte. Il peut inclure des espèces ou des lignes hors champ ; il ne sert jamais de total des titres.
2. **Chaque ligne** : nom commercial complet du produit, montant en euros, cours, variation du jour, +/- latentes, `PRU / quantité`.

Règles de lecture :

- Formats français : espace (insécable ou fine) comme séparateur de milliers, virgule décimale, signes `+`/`−`. `45 964,74 €` vaut `45964.74`.
- Identifier l'enveloppe par le contenu : les produits dont le nom contient « PEA » vont sur le PEA. En cas de doute (deux CTO, compte titres joint, PEA-PME, PER), ne pas importer cette capture et le signaler.
- Ignorer tout ce qui n'est pas une position : publicité, bouton « Voir plus », « Rechercher des valeurs », tri, navigation, barre d'état du téléphone.
- Recopier le **montant affiché**, au centime. Ne jamais le recalculer (`quantité × cours` est arrondi et diverge du montant réel).
- Garder les centimes pour contrôler la capture, puis arrondir chaque montant à l’euro le plus proche pour la saisie dans FinancIAl (`0,50 €` arrondi vers le haut).
- Contrôler la cohérence sur les montants arrondis : somme des lignes visibles vs total de l'en-tête (arrondi lui aussi). Un écart est normal s'il correspond à des espèces ; l'expliquer sans créer de ligne de liquidités. Un écart inexpliqué bloque l'import.
- Une ligne coupée, floue, chevauchée ou un chiffre ambigu ⇒ ne jamais deviner : ne pas importer cette capture et le signaler.
- Une capture ne prouve pas l'absence d'une position : la liste peut être scrollée ou partielle, et un support détenu sur un autre courtier n'y figure jamais. **Absent de la capture ≠ vendu ≠ zéro.**
- Si une seule des deux captures est fournie, ne pas importer et le signaler.

## 2. Rapprocher avec le portefeuille

Lire d'abord `src/lib/market.ts` (catalogue public des instruments : `symbol`, `code`, `isin`, `name`) pour faire le pont entre un nom Boursorama et un code FinancIAl.

1. Ouvrir l'application via le MCP **Playwright** uniquement, sur l'URL locale servie par `npm run dev` (3000 par défaut, ou le port déjà actif), avec la session existante.
2. Onglet **Saisie des données** (`#settings`) : toutes les lignes sont présentes, y compris SCPI, Livret A, obligations, or et crypto. Relever pour chacune `Nom N`, `Classe d’actifs`, `Enveloppe`, `Code`, `Montant`.
3. Rapprocher **par enveloppe + identité du produit**, jamais par le montant seul :
   - Le libellé FinancIAl est souvent plus court que le nom commercial complet. Résoudre le `code` FinancIAl (ISIN ou ticker) via `marketInstruments` et comparer le nom de l'instrument au nom Boursorama ; à défaut, rechercher publiquement l'ISIN du produit.
   - Une ligne Boursorama correspond à une seule ligne FinancIAl, dans la **même enveloppe**. Aucun repli CTO → Direct, aucune correspondance par classe d'actifs.
   - Le regroupement d'affichage « ETF Monde » de la vue Portefeuille boursier fusionne deux positions distinctes : ne jamais affecter le total groupé à une seule ligne. Dans l'éditeur, chaque support reste séparé.
   - Ne pas confondre : Bitcoin (ETP en CTO) avec Crypto, l'ETP or avec un autre produit or, les obligations CTO avec des Actions, un même produit détenu sur deux enveloppes.
4. Ambiguïté (deux candidats, nom trop proche, produit présent dans plusieurs enveloppes) ⇒ ne pas deviner : laisser la ligne de côté et la signaler dans le compte rendu.
5. Ligne Boursorama sans équivalent FinancIAl ⇒ ne pas créer de placement de sa propre initiative ; la signaler avec son montant sans la créer.
6. Ligne FinancIAl absente de la capture ⇒ vérifier d'abord s'il s'agit d'un support d'un autre courtier (CTO Trade Republic, saisi à la main) : dans ce cas, elle reste hors périmètre et n'est pas touchée. Sinon, ne jamais la mettre à zéro ni la supprimer ; la signaler.
7. Deux lignes Boursorama pour un même placement ⇒ ne pas additionner de sa propre initiative ; signaler le cas.

## 3. Écriture via l'interface

1. Onglet **Saisie des données**. Si le bandeau signale que de nouveaux montants sont disponibles (brouillon obsolète), cliquer **Recharger le brouillon** avant toute saisie ; sinon l'enregistrement est refusé.
2. Déplier les catégories repliées (boutons `aria-expanded="false"`) : les champs des lignes masquées ne sont pas rendus.
3. Repérer chaque ligne par la valeur de `input[aria-label="Nom N"]`, puis renseigner `input[aria-label="Montant N"]` avec `fill` (l'index `N` est stable pendant la saisie). La modification recalcule le total automatiquement.
4. Ne modifier aucun autre champ : **Classe d'actifs**, **Enveloppe**, **Code**, **Regroupement**, **Taux**, **Source**. Ne jamais saisir de code : cela changerait la source du taux. Saisir des montants entiers en euros, supérieurs ou égaux à zéro.
5. Vérifier chaque champ modifié et contrôler que `Total : …` correspond à l'ancien total plus la somme des écarts affichés. Les anciens montants peuvent conserver des centimes masqués : tolérer jusqu’à 0,50 € par champ modifié, arrondi à l’euro supérieur pour tenir compte de l’affichage du total. Puis cliquer **une seule fois** sur « Enregistrer mon portefeuille » et attendre le message « Portefeuille du jour enregistré… ».
6. En cas d'erreur (conflit de version, validation, réseau) : ne pas réessayer en aveugle. Relire l'état, rapporter, et ne reprendre qu'après avoir compris l'écart.
7. Ne jamais utiliser « Figer le mois en cours » ni toucher aux objectifs ou aux simulations. L'enregistrement crée le relevé du jour : ne pas antidater.

## 4. Tableau récapitulatif après enregistrement

Une fois l'enregistrement réussi, produire systématiquement le tableau des montants appliqués, en Markdown, avec une colonne de variation :

| Enveloppe | Placement | Avant | Après | Variation |
|---|---|---:|---:|---:|
| PEA | … | 1 000 € | 1 005 € | +0,50 % |
| CTO | … | 2 000 € | 1 980 € | −1,00 % |

Règles de présentation :

- Une ligne par montant effectivement modifié, regroupées **PEA puis CTO** ; utiliser le libellé FinancIAl (pas le nom commercial Bourso).
- Montants avant/après en euros entiers, tels qu’affichés dans l’éditeur : `30 881 €`. L'écart espèces, les totaux et les variations de total sont eux aussi arrondis à l'entier : aucune somme n'est exprimée au centime.
- Variation = `(après − avant) / avant × 100`, signe explicite (`+`/`−`), deux décimales, virgule française. Afficher `—` si l'ancien montant est nul.
- Suivre le tableau de trois totaux en puces :
  - **PEA : X € → Y € (+Δ €)** ;
  - **CTO Bourso : X € → Y € (−Δ €)**, calculé sur les seules lignes rapprochées de la capture ;
  - **Portefeuille : X € → Y € (+Δ €)**.
- Ajouter en dessous, en clair : les lignes hors périmètre (autre courtier, saisie manuelle) avec leur montant inchangé, l'écart espèces éventuel entre la somme des lignes capturées et l'en-tête, et les lignes laissées de côté avec leur motif.
- Ne pas inclure les lignes inchangées dans le tableau ; les mentionner seulement si elles sont hors périmètre ou ambiguës.

## 5. Vérification

1. Recharger l'application par une navigation complète (un simple changement de fragment ne recharge pas).
2. Contrôler dans **Vue d'ensemble** (Or, Bitcoin, Obligations, Actions) et dans **Portefeuille boursier** (PEA/CTO ; le regroupement « ETF Monde » peut masquer la séparation de ses composants).
3. Relever les valeurs réellement affichées avec Playwright et joindre une capture. Sans rechargement vérifié, ne pas annoncer un succès.
4. Produire le tableau de la section 4 avec la date du relevé, l'écart espèces, les lignes hors périmètre et la mention de persistance après rechargement.

## Sécurité et conservation

- Les captures et les montants sont des données privées : ne jamais les versionner, ni les copier dans le dépôt, un commit, une PR ou un fichier public.
- Si un fichier temporaire est nécessaire : répertoire unique sous `/tmp/opencode`, permissions `0600`, suppression après succès. En cas d'échec, indiquer qu'il reste local sans en exposer le contenu.
- Ne jamais lire ni manipuler les identifiants bancaires ; aucune capture ne doit contenir de numéro de compte complet. Si c'est le cas, le signaler sans le recopier.
