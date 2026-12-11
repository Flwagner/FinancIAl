import { livePositions, type MarketData } from './market';
import { aggregate, allocationComparison, currentSnapshot, dashboardEstimate, euro, monthlyReadings, percent, summarize, type Portfolio, type Position } from './portfolio';
import { latestScpi, scpiAllocation, scpiAllocationLabel, scpiPositions, scpiSummary, type ScpiLine } from './scpi';
import { scpiCapitalHistory } from './scpi-history';
import { ageOnDate } from './simulation-age';
import { weightedTaxRate } from './simulation-defaults';
import { groupStockLines } from './stock-groups';
import { annualStockPerformance, annualStockSimulation, instrumentFor, periods, referenceFor, simulate, type History } from './stock-simulation';
import { stockCoverageLabel } from './stock-sort';
import { coherentImpact, impactPresentation, parisDay } from './sync-impact';

const missing = 'Non disponible';
const money = (value: number | null | undefined) => value == null ? missing : euro(value);
const signedMoney = (value: number) => `${value > 0 ? '+' : ''}${euro(value)}`;
const monthly = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rateLabel = (rate: number | null) => rate === null ? missing : percent(rate);
const weight = (amount: number, total: number) => total > 0 ? percent(amount / total * 100) : missing;
const placementHeaders = ['Placement', 'Catégorie', 'Enveloppe', 'Code / ISIN'];

function placementCells(position: Position) {
  return [position.name, position.category, position.envelope || 'Non renseignée', position.code];
}

function scpiRateSource(position: Position, line: ScpiLine | undefined) {
  if (position.rateSource === 'louve' && line?.rateReference === 'general' && line.rate !== undefined) {
    return 'Louve Invest · fiche générale sans année';
  }
  const source = position.rateSource === 'louve' && line?.rate !== undefined ? 'Louve Invest' : 'Taux du relevé';
  return position.rateAsOf ? `${source} · ${position.rateAsOf}` : source;
}

function cell(value: string) {
  return value.replace(/[\r\n\t]+/g, ' ').trim().replace(/[\\|`*_\[\]<>~]/g, '\\$&') || '—';
}

function table(headers: string[], rows: string[][]) {
  if (!rows.length) return 'Aucune donnée.';
  const row = (cells: string[]) => `| ${cells.map(cell).join(' | ')} |`;
  return [row(headers), row(headers.map(() => '---')), ...rows.map(row)].join('\n');
}

function stockContext(data: Portfolio, market: MarketData, history: History | null, now: Date) {
  const { positions, total, rate } = annualStockPerformance(currentSnapshot(data), market, 'Tous', now);
  if (!positions.length) return '## Portefeuille boursier\n\nAucun placement dans la catégorie Actions.';
  const sections = [
    '## Portefeuille boursier',
    `- Périmètre : toutes les enveloppes de la catégorie Actions, ${euro(total)} déjà inclus dans le patrimoine.\n`
      + `- Rendement estimé de la catégorie Actions dans la Vue d’ensemble : ${percent(rate)}.`,
    'Les performances ci-dessous sont pondérées par les montants actuels. Elles utilisent les cours ajustés Yahoo Finance, sans conversion en EUR ni ajout de dividendes. Elles ne mesurent pas les gains réels du portefeuille. Une couverture partielle sur les périodes courtes exclut les placements non couverts et renormalise les poids.',
  ];
  if (!history) return [...sections, 'Historiques de clôture indisponibles : les performances par période et la couverture ne peuvent pas être vérifiées. Voir le tableau « Tous les placements ».'].join('\n\n');

  const results = periods.map(period => ({
    period,
    result: period === '1 an' ? annualStockSimulation(positions, history, now) : simulate(positions, history, period, now),
  }));
  const simulated = new Map(results.flatMap(({ result }) => result.lines
    .filter(line => line.simulated).map(({ position }) => [position.id, position] as const)));
  if (simulated.size) sections.push([...simulated.values()].map(position =>
    `- ${cell(position.name)} · ${cell(position.envelope)} : simulation théorique à ${percent(position.rate)} par an, faute d’historique de clôture. Ce taux reprend celui saisi pour ce placement.`
  ).join('\n'));
  const stockGroups = results.flatMap(({ period, result }) => groupStockLines(result.lines)
    .filter(group => group.members.length > 1)
    .map(group => [group.position.name, group.members.map(member => member.position.name).join(' · '),
      period, euro(group.position.amount), weight(group.position.amount, total), rateLabel(group.rate)]));
  sections.push(
    'Sur 1 an, le taux affiché peut s’appuyer sur des taux de relevé ou des taux manuels même si la courbe ne peut pas être reconstruite. La couverture indique la part du capital dont le taux peut être reconstruit.',
    table(['Période', 'Performance', 'Capital couvert', 'Dates de la courbe'], results.map(({ period, result }) => [
      period, rateLabel(result.rate), percent(result.coverage),
      result.points.length ? `${result.points[0].date} → ${result.points.at(-1)!.date}` : missing,
    ])),
    'Les tableaux par période reprennent les mêmes noms de placements que le tableau « Tous les placements ».',
    ...results.map(({ period, result }) => `### ${period}\n\n${table(
      [...placementHeaders, 'Montant', 'Poids dans la catégorie Actions', 'Performance', 'Couverture et référence'],
      result.lines.map(line => {
        const instrument = instrumentFor(line.position);
        const reference = !line.simulated && instrument
          && `${referenceFor(line.position)} (${instrument.currency}${'referenceNote' in instrument ? ', approximation' : ''})`;
        const annualWindow = period === '1 an' && !line.reason && line.prices.length
          ? `${line.prices[0].date} → ${line.prices.at(-1)!.date}` : '';
        const coverage = line.simulated && !line.reason ? `Indice théorique à ${percent(line.position.rate)} par an` : stockCoverageLabel(line);
        return [...placementCells(line.position), euro(line.position.amount), weight(line.position.amount, total),
          rateLabel(line.rate), [coverage, reference, annualWindow].filter(Boolean).join(' · ')];
      }),
    )}`),
  );
  if (stockGroups.length) sections.push(
    '### Sous-totaux par groupe de placements',
    'Chaque groupe reprend des placements déjà comptabilisés dans la catégorie Actions. Les montants des groupes ne s’ajoutent pas à ceux des placements.',
    table(['Groupe de placements', 'Placements du groupe', 'Période', 'Montant du groupe', 'Poids dans la catégorie Actions', 'Performance'], stockGroups),
  );
  return sections.join('\n\n');
}

function scpiContext(data: Portfolio) {
  const positions = scpiPositions(data);
  if (!positions.length) return '## Portefeuille SCPI\n\nAucun placement dans la catégorie SCPI.';
  const last = latestScpi(data);
  const { total, annual, incompleteIncome, completeGain, invested, gain, withdrawal } = scpiSummary(positions, last);
  const { points, incompletePayments } = scpiCapitalHistory(data);
  return [
    '## Portefeuille SCPI',
    [
      `- Dernier import Louve Invest : ${last?.capturedAt ?? missing}.`,
      `- Montant de la catégorie SCPI, valorisé au prix de souscription : ${euro(total)}, déjà inclus dans le patrimoine.`,
      `- Valeur de retrait indicative : ${money(withdrawal)}.`,
      `- Revenus mensuels estimés : ${monthly.format(annual / 12)}${incompleteIncome ? ' (partiels, taux manquants)' : ` · taux pondéré ${weight(annual, total)}`}.`,
      `- Plus/moins-value latente, frais inclus : ${completeGain ? signedMoney(gain) : missing}${completeGain && invested > 0 ? ` (${percent(gain / invested * 100)})` : ''}.`,
    ].join('\n'),
    table([...placementHeaders, 'Montant', 'Poids dans la catégorie SCPI', 'Parts', 'Détention', 'Montant investi', 'Valeur de retrait indicative', 'Plus/moins-value latente', 'Rendement estimé', 'Source et date du taux', 'Revenu mensuel estimé'], positions.map(p => {
      const line = last?.positions.find(item => item.id === p.scpiId);
      const comparable = line && p.amountSource !== 'manual';
      return [
        ...placementCells(p), euro(p.amount), weight(p.amount, total),
        line?.shares.toLocaleString('fr-FR') ?? missing, line?.ownership.join(', ') ?? missing, money(line?.invested),
        money(comparable ? line.withdrawalValue : null), comparable ? signedMoney(p.amount - line.invested) : missing,
        p.scpiRateUnavailable ? missing : percent(p.rate), scpiRateSource(p, line),
        p.scpiRateUnavailable ? missing : monthly.format(p.amount * p.rate / 1200),
      ];
    })),
    ...(['countries', 'sectors'] as const).map(field => `### Répartition ${field === 'countries' ? 'géographique' : 'sectorielle'}\n\n${table(
      [field === 'countries' ? 'Pays' : 'Secteur', 'Montant', 'Poids dans la catégorie SCPI'],
      scpiAllocation(data, field).sort((a, b) => b.value - a.value).map(({ name, value }) => [scpiAllocationLabel(field, name), euro(value), weight(value, total)]),
    )}`),
    '### Historique SCPI',
    'Le montant valorisé et les flux nets cumulés (achats moins ventes) sont des séries distinctes.'
      + (incompletePayments ? ' Flux non disponibles : certaines opérations ont un statut non reconnu.' : ''),
    table(['Date', 'Montant valorisé', 'Flux nets cumulés'], points.map(point => [point.date, money(point.capital), money(point.netPayments)])),
  ].join('\n\n');
}

function personalContext(data: Portfolio, date: string) {
  const age = ageOnDate(data.birthDate, date);
  const { annualGrossSalary, marginalTaxRate, primaryHomeMortgage, primaryHomeMortgageRemainingYears, notes } = data.personalContext ?? {};
  const details: string[] = [];
  if (age !== null) details.push(`- Âge : ${age} ${age === 1 ? 'an' : 'ans'}.`);
  if (annualGrossSalary !== undefined) details.push(`- Salaire annuel brut : ${euro(annualGrossSalary)}.`);
  if (marginalTaxRate !== undefined) details.push(`- Tranche marginale d’imposition (TMI) : ${percent(marginalTaxRate)}.`);
  const mortgage = primaryHomeMortgageRemainingYears ?? primaryHomeMortgage;
  if (mortgage !== undefined) {
    let status = 'Aucun crédit en cours';
    if (mortgage === true) status = 'En cours';
    if (typeof mortgage === 'number' && mortgage > 0) {
      status = mortgage === 1 ? 'En cours, 1 an restant' : `En cours, ${mortgage} ans restants`;
    }
    details.push(`- Crédit immobilier sur la résidence principale : ${status}.`);
  }
  const noteSections = notes?.trim() ? ['### Notes de contexte', notes] : [];
  if (!details.length && !noteSections.length) return [];
  return [
    '## Contexte personnel',
    ...(details.length ? [details.join('\n')] : []),
    ...noteSections,
  ];
}

/** Un document d’analyse, indépendant de l’onglet, sans identifiants du compte. */
export function portfolioContext(data: Portfolio, market: MarketData, history: History | null, now = new Date()) {
  const date = parisDay(now);
  const snapshot = currentSnapshot(data);
  const live = livePositions(snapshot, market, now);
  const { positions, categoryRates } = live;
  const { total, rate, annual, monthly: equivalent } = dashboardEstimate(positions, categoryRates);
  const categories = aggregate(positions, 'category');
  const target = data.allocationTarget;
  const lastScpi = latestScpi(data);
  const monthlyHistory = monthlyReadings(data.readings, data.monthlySnapshots).filter(reading => !reading.projected);
  const baseline = monthlyHistory.at(-1);
  const impact = coherentImpact(snapshot, market, data.updatedAt, now);
  const summary = [
    `- Généré le ${date} (heure de Paris).`,
    `- Mise à jour des montants : ${data.updatedAt && Number.isFinite(Date.parse(data.updatedAt)) ? parisDay(data.updatedAt) : missing}.`,
    `- Dernier relevé détaillé : ${snapshot?.date ?? missing}${snapshot?.projected ? ' (ancien relevé projeté utilisé en repli)' : ''}.`,
    ...(snapshot ? [
      `- Patrimoine actuel : ${euro(total)}${baseline ? ` · variation depuis ${baseline.date.slice(0, 7)} : ${euro(total - baseline.total)}` : ''}.`,
      `- Rendement pondéré estimé : ${percent(rate)} · gain annuel estimé : ${euro(annual)} · équivalent mensuel : ${euro(equivalent)}.`,
    ] : ['- Aucun relevé détaillé disponible pour la situation actuelle.']),
    `- Objectifs : capital ${euro(data.goals.capital)} · gain annuel ${euro(data.goals.annual)} · équivalent mensuel ${euro(data.goals.monthly)}.`,
  ];
  if (impact) {
    const change = impactPresentation(impact.before_rate, impact.after_rate);
    summary.push(`- Évolution de l’estimation de rendement, à montants constants : ${change.transition} (${change.points})${impact.reference_at ? ` · référence du ${parisDay(impact.reference_at)}` : ''} · données du ${parisDay(impact.synced_at)}${impact.partial ? ' · données partielles' : ''}.`);
  }
  const allocation = target
    ? allocationComparison(categories, target).map(row => [row.name, euro(row.value), weight(row.value, total), percent(row.target), total > 0 ? `${row.gap > 0 ? '+' : ''}${percent(row.gap).replace(' %', ' pts')}` : missing])
    : categories.map(row => [row.name, euro(row.value), weight(row.value, total), '—', '—']);
  const notes = [...new Set([market.error, ...live.warnings, ...live.referenceNotes,
    positions.some(p => p.scpiRateUnavailable) ? 'Certains taux SCPI sont indisponibles : l’estimation globale est incomplète.' : '',
  ].filter((note): note is string => !!note))];
  return [
    '# FinancIAl — Contexte patrimonial',
    ...personalContext(data, date),
    '## Vue d’ensemble',
    summary.join('\n'),
    'La variation du patrimoine inclut les apports et retraits non isolés. Les gains estimés découlent du taux pondéré : ils ne représentent pas des gains réalisés ni des revenus encaissés.',
    ...(notes.length ? [`### Qualité et sources des taux\n\n${table(['Note'], notes.map(note => [note]))}`] : []),
    '### Allocation par catégorie',
    table(['Catégorie', 'Montant', 'Poids dans le portefeuille', 'Cible', 'Écart', 'Rendement estimé', 'Gain mensuel estimé', 'Fiscalité indicative (Simulation)'], allocation.map(row => {
      const held = positions.filter(p => p.category === row[0]);
      const stats = summarize(held, categoryRates);
      const tax = weightedTaxRate(row[0], held);
      return [...row, stats.total ? percent(stats.rate) : missing, stats.total ? euro(stats.monthly) : missing, tax === null ? '—' : percent(tax)];
    })),
    ...(total > 0 ? [
      'Fiscalité indicative : hypothèses par défaut de Simulation, pondérées par les montants actuellement détenus dans chaque enveloppe de la catégorie. Elles s’appliquent aux revenus ou aux gains selon la catégorie et ne représentent pas l’impôt réellement payé.',
      ...(categories.some(category => category.name === 'SCPI' && category.value > 0) ? [
        'SCPI : l’hypothèse de Simulation est un taux effectif global France + Europe. Elle ne correspond ni à la TMI seule ni à un calcul fiscal par pays.',
      ] : []),
    ] : []),
    '### Allocation par enveloppe',
    table(['Enveloppe', 'Montant', 'Poids dans le portefeuille'], aggregate(positions, 'envelope').map(row => [row.name, euro(row.value), weight(row.value, total)])),
    '### Tous les placements',
    table([...placementHeaders, 'Montant', 'Poids dans le portefeuille', 'Rendement estimé', 'Source et date du taux'], positions.map((p, index) => {
      const categoryRate = Object.hasOwn(categoryRates, p.category) ? categoryRates[p.category] : undefined;
      const marketReturn = p.rateSource === 'market' && p !== snapshot?.positions[index]
        ? market.returns.find(value => value.symbol === referenceFor(p)) : undefined;
      const scpi = p.category === 'SCPI';
      const louveLine = scpi ? lastScpi?.positions.find(line => line.id === p.scpiId) : undefined;
      const source = categoryRate !== undefined ? 'Taux de catégorie'
        : marketReturn ? `Yahoo Finance · ${marketReturn.symbol} (${marketReturn.currency}) · ${marketReturn.start_date} → ${marketReturn.as_of}`
        : p.rateSource === 'market' ? 'Taux du relevé (repli marché)'
        : scpi ? scpiRateSource(p, louveLine) : 'Taux du relevé';
      const date = categoryRate === undefined && !marketReturn && (!scpi || p.rateSource === 'market') && p.rateAsOf ? ` · ${p.rateAsOf}` : '';
      return [...placementCells(p), euro(p.amount), weight(p.amount, total),
        p.scpiRateUnavailable && categoryRate === undefined ? missing : percent(categoryRate ?? p.rate), source + date];
    })),
    '### Historique mensuel figé',
    table(['Mois', 'Patrimoine'], monthlyHistory.map(reading => [reading.date.slice(0, 7), euro(reading.total)])),
    stockContext(data, market, history, now),
    scpiContext(data),
  ].join('\n\n') + '\n';
}
