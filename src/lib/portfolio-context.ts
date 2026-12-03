import { livePositions, type MarketData } from './market';
import { aggregate, allocationComparison, currentSnapshot, dashboardEstimate, euro, monthlyReadings, percent, summarize, type Portfolio } from './portfolio';
import { latestScpi, scpiAllocation, scpiAllocationLabel, scpiPositions, scpiSummary } from './scpi';
import { scpiCapitalHistory } from './scpi-history';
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
  if (!positions.length) return '## Portefeuille boursier\n\nAucune ligne Actions.';
  const sections = [
    '## Portefeuille boursier',
    `- Périmètre : toutes les enveloppes de la catégorie Actions, ${euro(total)} déjà inclus dans le patrimoine.\n`
      + `- Taux annuel de la poche Actions dans la Vue d’ensemble : ${percent(rate)}.`,
    'Les performances ci-dessous sont pondérées par les montants actuels. Elles utilisent les cours ajustés Yahoo Finance, sans conversion en EUR ni ajout de dividendes. Elles ne mesurent pas les gains réels du portefeuille. Une couverture partielle sur les périodes courtes exclut les lignes non couvertes et renormalise les poids.',
  ];
  if (!history) return [...sections, 'Historiques de clôture indisponibles : les performances par période et la couverture ne peuvent pas être vérifiées. Voir les taux du tableau des placements.'].join('\n\n');

  const results = periods.map(period => ({
    period,
    result: period === '1 an' ? annualStockSimulation(positions, history, now) : simulate(positions, history, period, now),
  }));
  const hasSimulation = results.some(({ result }) => result.lines.some(line => line.simulated));
  if (hasSimulation) sections.push('CGI dans le PEE, sans historique : indice théorique à 30 % par an dans cette section. Ce taux peut différer de celui de la Vue d’ensemble.');
  sections.push(
    'Sur 1 an, le taux affiché peut s’appuyer sur des taux de relevé ou des taux manuels même si la courbe ne peut pas être reconstruite. La couverture indique la part du capital dont le taux peut être reconstruit.',
    table(['Période', 'Performance', 'Capital couvert', 'Dates de la courbe'], results.map(({ period, result }) => [
      period, rateLabel(result.rate), percent(result.coverage),
      result.points.length ? `${result.points[0].date} → ${result.points.at(-1)!.date}` : missing,
    ])),
    'Les lignes de détail ci-dessous décrivent les mêmes positions pour chaque période. ETF Monde regroupe WPEA et DCAM, qui restent distincts dans la liste des placements.',
    ...results.map(({ period, result }) => `### ${period}\n\n${table(
      ['Placement', 'Enveloppe', 'Montant', 'Poids dans Actions', 'Performance', 'Couverture et référence'],
      groupStockLines(result.lines).map(line => [
        line.position.name, line.position.envelope, euro(line.position.amount), weight(line.position.amount, total), rateLabel(line.rate),
        line.members.map(member => {
          const instrument = instrumentFor(member.position);
          const reference = member.simulated ? 'hypothèse CGI à 30 % par an'
            : instrument && `${referenceFor(member.position)} (${instrument.currency}${'referenceNote' in instrument ? ', approximation' : ''})`;
          const annualWindow = period === '1 an' && !member.reason && member.prices.length
            ? `${member.prices[0].date} → ${member.prices.at(-1)!.date}` : '';
          return [line.members.length > 1 && member.position.name, stockCoverageLabel(member), reference, annualWindow].filter(Boolean).join(' · ');
        }).join(' ; '),
      ]),
    )}`),
  );
  return sections.join('\n\n');
}

function scpiContext(data: Portfolio) {
  const positions = scpiPositions(data);
  if (!positions.length) return '## Portefeuille SCPI\n\nAucune ligne SCPI.';
  const last = latestScpi(data);
  const { total, annual, incompleteIncome, completeGain, invested, gain, withdrawal } = scpiSummary(positions, last);
  const { points, incompletePayments } = scpiCapitalHistory(data);
  return [
    '## Portefeuille SCPI',
    [
      `- Dernier import Louve Invest : ${last?.capturedAt ?? missing}.`,
      `- Capital valorisé au prix de souscription : ${euro(total)}, déjà inclus dans le patrimoine.`,
      `- Valeur de retrait indicative : ${money(withdrawal)}.`,
      `- Revenus mensuels estimés : ${monthly.format(annual / 12)}${incompleteIncome ? ' (partiels, taux manquants)' : ` · taux pondéré ${weight(annual, total)}`}.`,
      `- Plus/moins-value latente, frais inclus : ${completeGain ? signedMoney(gain) : missing}${completeGain && invested > 0 ? ` (${percent(gain / invested * 100)})` : ''}.`,
    ].join('\n'),
    table(['SCPI', 'Parts', 'Détention', 'Investi', 'Valorisation', 'Poids SCPI', 'Retrait indicatif', 'Plus/moins-value latente', 'Taux annuel et référence', 'Revenu mensuel estimé'], positions.map(p => {
      const line = last?.positions.find(item => item.id === p.scpiId);
      const comparable = line && p.amountSource !== 'manual';
      const rateReference = p.rateSource === 'louve' && line?.rate === undefined ? 'taux du relevé conservé'
        : p.rateSource === 'louve' && line?.rateReference === 'general' ? 'Louve, fiche générale sans année'
        : [p.rateSource === 'louve' ? 'Louve' : 'Relevé', p.rateAsOf?.slice(0, 4)].filter(Boolean).join(' ');
      return [
        p.name, line?.shares.toLocaleString('fr-FR') ?? missing, line?.ownership.join(', ') ?? missing, money(line?.invested),
        euro(p.amount), weight(p.amount, total), money(comparable ? line.withdrawalValue : null), comparable ? signedMoney(p.amount - line.invested) : missing,
        p.scpiRateUnavailable ? missing : `${percent(p.rate)} · ${rateReference}`,
        p.scpiRateUnavailable ? missing : monthly.format(p.amount * p.rate / 1200),
      ];
    })),
    ...(['countries', 'sectors'] as const).map(field => `### Répartition ${field === 'countries' ? 'géographique' : 'sectorielle'}\n\n${table(
      [field === 'countries' ? 'Pays' : 'Secteur', 'Capital', 'Poids SCPI'],
      scpiAllocation(data, field).sort((a, b) => b.value - a.value).map(({ name, value }) => [scpiAllocationLabel(field, name), euro(value), weight(value, total)]),
    )}`),
    '### Historique SCPI',
    'Les valorisations et les flux nets cumulés (achats moins ventes) sont des séries distinctes. Un flux ne constitue pas une valorisation.'
      + (incompletePayments ? ' Flux non disponibles : certaines opérations ont un statut non reconnu.' : ''),
    table(['Date', 'Capital valorisé', 'Flux nets cumulés'], points.map(point => [point.date, money(point.capital), money(point.netPayments)])),
  ].join('\n\n');
}

/** Un document d’analyse, indépendant de l’onglet, sans champs du compte. */
export function portfolioContext(data: Portfolio, market: MarketData, history: History | null, now = new Date()) {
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
    `- Généré le ${parisDay(now)} (heure de Paris).`,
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
    '## Vue d’ensemble',
    summary.join('\n'),
    'La variation du patrimoine inclut les apports et retraits non isolés. Les gains estimés découlent du taux pondéré : ils ne représentent pas des gains réalisés ni des revenus encaissés.',
    ...(notes.length ? [`### Qualité et sources des taux\n\n${table(['Note'], notes.map(note => [note]))}`] : []),
    '### Allocation par catégorie',
    table(['Catégorie', 'Montant', 'Poids', 'Cible', 'Écart', 'Rendement estimé', 'Gain mensuel estimé'], allocation.map(row => {
      const stats = summarize(positions.filter(p => p.category === row[0]), categoryRates);
      return [...row, stats.total ? percent(stats.rate) : missing, stats.total ? euro(stats.monthly) : missing];
    })),
    '### Allocation par enveloppe',
    table(['Enveloppe', 'Montant', 'Poids'], aggregate(positions, 'envelope').map(row => [row.name, euro(row.value), weight(row.value, total)])),
    '### Tous les placements',
    table(['Placement', 'Catégorie', 'Enveloppe', 'Code / ISIN', 'Montant', 'Poids global', 'Taux retenu', 'Source et date du taux'], positions.map((p, index) => {
      const categoryRate = Object.hasOwn(categoryRates, p.category) ? categoryRates[p.category] : undefined;
      const marketReturn = p.rateSource === 'market' && p !== snapshot?.positions[index]
        ? market.returns.find(value => value.symbol === referenceFor(p)) : undefined;
      const fromLouve = p.rateSource === 'louve';
      const louveLine = fromLouve ? lastScpi?.positions.find(line => line.id === p.scpiId) : undefined;
      const source = categoryRate !== undefined ? 'Taux de catégorie'
        : marketReturn ? `Yahoo Finance · ${marketReturn.symbol} (${marketReturn.currency}) · ${marketReturn.start_date} → ${marketReturn.as_of}`
        : p.rateSource === 'market' ? 'Taux du relevé (repli marché)'
        : fromLouve && louveLine?.rate !== undefined ? `Louve Invest${louveLine.rateReference === 'general' ? ' · fiche générale sans année' : ''}` : 'Taux du relevé';
      const date = categoryRate === undefined && !marketReturn && p.rateAsOf ? ` · ${p.rateAsOf}` : '';
      return [p.name, p.category, p.envelope, p.code, euro(p.amount), weight(p.amount, total),
        p.scpiRateUnavailable && categoryRate === undefined ? missing : percent(categoryRate ?? p.rate), source + date];
    })),
    '### Historique mensuel figé',
    table(['Mois', 'Patrimoine'], monthlyHistory.map(reading => [reading.date.slice(0, 7), euro(reading.total)])),
    stockContext(data, market, history, now),
    scpiContext(data),
  ].join('\n\n') + '\n';
}
