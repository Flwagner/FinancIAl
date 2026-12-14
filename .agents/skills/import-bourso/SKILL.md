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

## 0. Chemin rapide (à suivre par défaut)

L'import complet tient en **~11 appels**. Toute étape qui sort de ce plan doit avoir une raison explicite.

1. **Port** (1 appel shell) — identifier le serveur par son `<title>`, pas par le port supposé :

   ```sh
   for p in 3000 3001 3002; do printf '%s ' "$p"; curl -s -m 2 "http://localhost:$p/" | grep -o '<title>[^<]*' | cut -c8-; done
   ```

   Attendu : `FinancIAl — Mon patrimoine`. Le port 3000 peut servir un autre projet (ex. Chronodrive MCP) et répondre `200` : ne jamais s'y fier sans le titre.

2. `browser_navigate` vers `http://localhost:<port>/#settings`.
3. `browser_evaluate` avec le snippet **A** (§6) → lignes, total, date, catégories repliées. Si `rows` est vide, l'application affiche l'écran de connexion : se connecter une fois (§2.1) puis relancer le snippet ; ne jamais réessayer en boucle.
4. `browser_fill_form` avec un seul appel pour tous les montants modifiés (`Montant N`, où `N` est le `n` du snippet A, **pas** le rang affiché).
5. `browser_evaluate` **A** à nouveau → relire les valeurs, recalculer le total attendu.
6. `browser_click` sur `button:has-text("Enregistrer mon portefeuille")` (une seule fois).
7. `browser_evaluate` sur `[role=status]` → message de succès.
8. `browser_navigate` vers `/` puis snippet **C** → Vue d'ensemble.
9. `browser_navigate` vers `/#actions` puis snippet **D** → Portefeuille boursier.
10. `browser_take_screenshot` (`.playwright-mcp/…png`, `scale: "css"`).

Gains à ne pas gâcher :

- **Ne jamais faire de `browser_snapshot` complet de `#settings`** : la page rend ~25 lignes × 9 champs, soit plusieurs milliers de lignes de YAML. Les snippets A/C/D rendent la même information en une trentaine de lignes.
- **Naviguer par URL (`#settings`, `#actions`) plutôt que par clic** : un rechargement complet suffit et les refs `eNN` ne sont jamais périmés.
- **Un seul `browser_fill_form`** pour tous les champs.
- **Aucun `fill` sur une ligne inchangée** : un `fill` à valeur identique fait croire à une modification et fausse la lecture des écarts.
- Pas besoin de `src/lib/market.ts` ni de recherche ISIN en ligne quand le code est déjà connu (§2, tableau de correspondance).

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

1. Ouvrir l'application via le MCP **Playwright** uniquement, sur le port identifié au §0, avec la session existante (ne pas ressaisir d'identifiants si le compte est déjà visible). Si l'écran de connexion s'affiche, les identifiants sont dans `.env.local` (`FINANCIAL_LOGIN`, `FINANCIAL_PASSWORD`) : ne jamais les afficher ni les recopier ailleurs.
2. Onglet **Saisie des données** (`#settings`) : toutes les lignes sont présentes, y compris SCPI, Livret A, obligations, or et crypto. Snippet **A** (§6).
3. Rapprocher **par enveloppe + identité du produit** (Nom + Code/ISIN), jamais par le montant ni par l'index `N` (qui change d'une session à l'autre). Le tableau ci-dessous couvre le cas courant ; il vaut contrôle croisé du `Code` renvoyé par le snippet A :

   | Capture Boursorama | Ligne FinancIAl (Nom) | Enveloppe | Code attendu |
   |---|---|---|---|
   | AMUNDI PEA ASIE EMERGENTE … | ETF Asie | PEA | FR0013412012 |
   | AMUNDI PEA EMERGENT … ESG TRANSITION | ETF Emerging | PEA | FR0013412020 |
   | AMUNDI PEA MONDE MSCI WORLD … | DCAM | PEA | FR001400U5Q4 |
   | AMUNDI PEA MSCI EUROPE … | ETF Europe | PEA | FR0013412038 |
   | ISHARES MSCI WORLD SWAP PEA … | WPEA | PEA | IE0002XZSHO1 |
   | COINSHARES BITCOIN ETF | Bitcoin | CTO | GB00BLD4ZL17 |
   | AMUNDI PHYSICAL GOLD ETC … | Or | CTO | FR0013416716 |
   | *(ancien, archivé)* GOLD/SGE OPEN | — | CTO | FRSGE001BQW9 |
   | ISHARES CORE GLOBAL AGGREGATE BOND … | Obligations | CTO | IE00BDBRDM35 |
   | *(absent des captures)* JEQP | JEQP | CTO | IE000U9J8HX9 — Trade Republic, hors périmètre |

   Si un `Code` ne correspond pas au tableau (produit remplacé, nouvelle ligne), lire `src/lib/market.ts` (`symbol`, `code`, `isin`, `name`) ou rechercher l'ISIN publiquement, puis signaler l'écart. Ne jamais saisir de code dans l'éditeur pour « réparer » une correspondance.
4. Ambiguïté (deux candidats, nom trop proche, produit présent dans plusieurs enveloppes) ⇒ ne pas deviner : laisser la ligne de côté et la signaler dans le compte rendu.
5. Ligne Boursorama sans équivalent FinancIAl ⇒ ne pas créer de placement de sa propre initiative ; la signaler avec son montant sans la créer.
6. Ligne FinancIAl absente de la capture ⇒ vérifier d'abord s'il s'agit d'un support d'un autre courtier (CTO Trade Republic, saisi à la main) : dans ce cas, elle reste hors périmètre et n'est pas touchée. Sinon, ne jamais la mettre à zéro ni la supprimer ; la signaler.
7. Deux lignes Boursorama pour un même placement ⇒ ne pas additionner de sa propre initiative ; signaler le cas.
8. Ne pas confondre : Bitcoin (ETP en CTO) avec Crypto, l'ETP or avec un autre produit or, les obligations CTO avec des Actions. Le regroupement d'affichage « ETF Monde » de la vue Portefeuille boursier fusionne deux positions distinctes (WPEA + DCAM) : ne jamais affecter le total groupé à une seule ligne.

## 3. Écriture via l'interface

1. Onglet **Saisie des données**. Si le snippet A renvoie `draftBanner: true` (brouillon obsolète), cliquer **Recharger le brouillon** avant toute saisie ; sinon l'enregistrement est refusé.
2. Si le snippet A liste des catégories dans `collapsed`, les déplier (clic sur le bouton de la catégorie) : les champs des lignes masquées ne sont pas rendus. Sinon, toutes les catégories sont déjà ouvertes.
3. Renseigner les montants avec **un seul** `browser_fill_form`, une entrée par ligne modifiée, `target: 'input[aria-label="Montant N"]'`, `type: 'textbox'`, valeur entière en euros (chaîne, sans séparateur). L'index `N` est stable pendant la saisie et la modification recalcule le total automatiquement.

   **`N` est le `n` renvoyé par le snippet A (numéro de l'`aria-label`), jamais le rang de la ligne à l'écran** : l'ordre du DOM est différent (SCPI d'abord, puis actions, puis le reste). Exemple mesuré : la 10ᵉ ligne affichée est WPEA, alors que `Montant 10` désigne **ETF Europe**. Ne jamais déduire `N` en comptant les noms dans le désordre d'affichage — reprendre la liste `rows` du snippet A et s'y référer par `n` + `nom` avant de remplir.
4. Ne jamais cibler une ligne SCPI (`source: louve`) : son `Montant` est `readonly`, et `browser_fill_form` échoue après 5 s de timeout. Ces montants viennent de Louve, pas des captures Bourso.
5. Ne modifier aucun autre champ : **Catégorie** (colonne « Classe d’actifs »), **Enveloppe**, **Code**, **Regroupement**, **Taux**, **Source**. Ne jamais saisir de code : cela changerait la source du taux.
6. Relancer le snippet **A** et contrôler :
   - chaque `montant` relu correspond à la valeur saisie ;
   - `total` = ancien total + Σ(nouveau − ancien) des lignes touchées, à l'arrondi près (les anciens montants peuvent garder des centimes masqués : tolérer 0,50 € par champ modifié, arrondi à l'euro supérieur).
7. Cliquer **une seule fois** sur `button:has-text("Enregistrer mon portefeuille")`, puis lire `[role=status]` : attendu « Portefeuille du jour enregistré. Les montants mensuels figés sont conservés. ».
8. En cas d'erreur (conflit de version, validation, réseau) : ne pas réessayer en aveugle. Relire l'état, rapporter, et ne reprendre qu'après avoir compris l'écart.
9. Ne jamais utiliser « Figer le mois en cours » ni toucher aux objectifs ou aux simulations. L'enregistrement crée le relevé du jour : ne pas antidater.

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

1. `browser_navigate` vers `/` (navigation complète : un simple changement de fragment ne recharge pas), puis snippet **C**.
2. `browser_navigate` vers `/#actions`, puis snippet **D** (PEA/CTO ; le regroupement « ETF Monde » masque la séparation de ses composants, vérifier que sa tuile vaut bien WPEA + DCAM).
3. Contrôler : total du patrimoine, total Actions, tuile « ETF Monde », poids Or / Bitcoin / Obligations, et cohérence avec le tableau du §4.
4. Joindre une capture (`browser_take_screenshot`, `scale: "css"`, fichier sous `.playwright-mcp/`, déjà ignoré par git). Sans rechargement vérifié, ne pas annoncer un succès.
5. Produire le tableau de la section 4 avec la date du relevé, l'écart espèces, les lignes hors périmètre et la mention de persistance après rechargement.

## 6. Contrat DOM et snippets (MCP Playwright)

### Contrat DOM de l'éditeur (`#settings`)

| Élément | Sélecteur / libellé |
|---|---|
| Nom | `input[aria-label="Nom N"]` |
| Classe d’actifs | `select[aria-label="Catégorie N"]` (le libellé du champ est « Catégorie », pas « Classe d’actifs ») |
| Enveloppe | `select[aria-label="Enveloppe N"]` |
| Code | `input[aria-label="Code N"]` |
| Regroupement | `input[aria-label="Regroupement N"]` |
| Montant | `input[aria-label="Montant N"]` (spinbutton). `N` = `n` du snippet A : l'ordre du DOM (et donc l'ordre d'affichage) diffère. `readonly` si la source est `louve` (SCPI) |
| Taux / Source | `input[aria-label="Taux N"]` / `select[aria-label="Source N"]` |
| Total | texte `Total : 247 847 €` (espaces fines) |
| Date du relevé | texte `Montants au JJ/MM/AAAA` |
| Enregistrer | bouton accessible « Enregistrer mon portefeuille » |
| Succès | `[role=status]` → « Portefeuille du jour enregistré… » |

### Snippet A — lire l'éditeur (1 appel, après `browser_navigate` sur `#settings`)

```js
async () => {
  for (let i = 0; i < 60; i++) {
    if (document.querySelector('input[aria-label^="Nom "]')) break;
    await new Promise(r => setTimeout(r, 200));
  }
  const val = (label, n) => {
    const el = document.querySelector('input[aria-label="' + label + ' ' + n + '"], select[aria-label="' + label + ' ' + n + '"]');
    return el ? el.value : null;
  };
  const rows = [...document.querySelectorAll('input[aria-label^="Nom "]')].map(inp => {
    const n = inp.getAttribute('aria-label').replace(/\D+/g, '');
    return { n: +n, nom: inp.value, cat: val('Catégorie', n), env: val('Enveloppe', n), code: val('Code', n), montant: val('Montant', n) };
  }).sort((a, b) => a.n - b.n);
  const text = document.body.innerText;
  return {
    rows,
    total: (text.match(/Total\s*:[^\n]*/) || [])[0] || null,
    date: (text.match(/Montants au\s*\n?\s*(\d{2}\/\d{2}\/\d{4})/) || [])[1] || null,
    draftBanner: /Recharger le brouillon/.test(text),
    collapsed: [...document.querySelectorAll('button[aria-expanded="false"]')].map(b => b.innerText.replace(/\n/g, ' ').trim()),
  };
}
```

Le snippet est idempotent : le relancer après `browser_fill_form` sert de contrôle (§3.5).

### Snippet C — Vue d'ensemble (après `browser_navigate` sur `/`)

```js
async () => {
  for (let i = 0; i < 60; i++) {
    if (/Patrimoine actuel/.test(document.body.innerText)) break;
    await new Promise(r => setTimeout(r, 200));
  }
  const lines = document.body.innerText.split('\n').map(s => s.trim()).filter(Boolean);
  const next = (label) => { const i = lines.indexOf(label); return i >= 0 ? lines[i + 1] : null; };
  return {
    metrics: ['Patrimoine actuel', 'Rendement global annualisé', 'Gain annuel estimé', 'Équivalent mensuel'].map(k => [k, next(k)]),
    allocation: [...document.querySelectorAll('.legend')].map(e => e.innerText.replace(/\n/g, ' | ')),
    focusActions: (document.body.innerText.match(/Focus actions\n([^\n]*)/) || [])[1] || null,
    date: (document.body.innerText.match(/Montants au\s*(\d{2}\/\d{2}\/\d{4})/) || [])[1] || null,
  };
}
```

### Snippet D — Portefeuille boursier (après `browser_navigate` sur `/#actions`)

```js
async () => {
  for (let i = 0; i < 60; i++) {
    if (document.querySelector('.stock-tile')) break;
    await new Promise(r => setTimeout(r, 200));
  }
  return {
    total: (document.body.innerText.match(/Montant détenu[^\n]*\n?([^\n]*)/) || [])[1] || null,
    tiles: [...document.querySelectorAll('.stock-tile')].map(e => e.innerText.replace(/\n/g, ' | ')),
    lines: [...document.querySelectorAll('.stock-table tbody tr')].map(tr =>
      [...tr.querySelectorAll('td')].slice(0, 3).map(td => td.innerText.replace(/\n/g, ' ').trim()).join(' · ')),
  };
}
```

### Pièges d'outils (vérifiés)

- `browser_click` exige `target` (ref `eNN` **ou** sélecteur CSS/Playwright) ; `element` seul est refusé.
- `browser_click` accepte un sélecteur, ex. `button:has-text("Enregistrer mon portefeuille")` : pas besoin de snapshot pour cliquer.
- `browser_evaluate` exécute la fonction **dans la page** : `setTimeout` y est disponible, et une fonction `async` est attendue (Playwright résout la promesse). En revanche, dans le script Code Mode de l'hôte, `setTimeout` n'existe pas.
- Les refs `eNN` périment à chaque navigation/rechargement : toujours re-snapshoter, ou préférer les sélecteurs.
- `browser_take_screenshot` exige `scale` ; le fichier doit être écrit sous une racine autorisée (le dépôt) — utiliser `.playwright-mcp/`, ignoré par git.
- `browser_wait_for({ text })` est une alternative au poll interne des snippets si l'hydratation tarde.

## Sécurité et conservation

- Les captures et les montants sont des données privées : ne jamais les versionner, ni les copier dans le dépôt, un commit, une PR ou un fichier public.
- Si un fichier temporaire est nécessaire : répertoire unique sous `/tmp/opencode`, permissions `0600`, suppression après succès. En cas d'échec, indiquer qu'il reste local sans en exposer le contenu.
- Ne jamais lire ni manipuler les identifiants bancaires ; aucune capture ne doit contenir de numéro de compte complet. Si c'est le cas, le signaler sans le recopier.
