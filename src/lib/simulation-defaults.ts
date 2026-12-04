import { livePositions, type MarketData } from './market';
import { currentSnapshot, type Portfolio, type Position } from './portfolio';
import type { SimulationLine } from './projection';

export type SimulationDefault = Pick<SimulationLine, 'name' | 'growth' | 'income' | 'reinvest' | 'sourcePositionId' | 'sourceCategory' | 'tax' | 'taxableGain'> & {
  amount: number;
  displayGroup?: string;
};
// Taux effectifs d'imposition proposés, en pourcentage du rendement brut.
// Ils ne sont jamais appliqués automatiquement : le bouton « Taux par enveloppe »
// les recopie, puis chaque ligne reste modifiable (régime réel, charges, emprunt).
export function defaultTaxRate(category: string, envelope: string): number {
  const basket = envelope.trim();
  if (category === 'Livret A') return 0;
  // SCPI : taux effectif global (France + Europe) constaté sur l’avis
  // d’imposition, régime réel. À ajuster si la TMI change.
  if (category === 'SCPI') return 25;
  // Bricks : flat taxe, comme un revenu du capital.
  if (category === 'Bricks') return 31.4;
  if (basket === 'PEA' || basket === 'PEE' || basket === 'PEA-PME') return 18.6;
  // Hypothèse simplifiée : contrat de plus de 8 ans, fraction éligible à 7,5 %
  // d’IR + 17,2 % de PS (exception assurance-vie en 2026), hors abattement annuel.
  if (basket === 'Assurance vie') return 24.7;
  // CTO, direct : plus-value mobilière au PFU 2026 (12,8 % + 18,6 %).
  return 31.4;
}

export function weightedTaxRate(category: string, held: Pick<Position, 'amount' | 'envelope'>[]): number | null {
  const amount = held.reduce((sum, p) => sum + p.amount, 0);
  if (!amount) return null;
  const weighted = held.reduce((sum, p) => sum + p.amount * defaultTaxRate(category, p.envelope), 0);
  return Number((weighted / amount).toFixed(2));
}

// Les cours ajustés incluent déjà les distributions : ne pas les ajouter
// une deuxième fois. Seules les poches de revenus identifiées sont séparées.
function rates(category: string, rate: number) {
  return category === 'SCPI' || category === 'Bricks'
    ? { growth: 0, income: Math.max(0, rate), reinvest: false }
    : { growth: rate, income: 0, reinvest: true };
}
function taxes(category: string, envelope: string) {
  // Seule la SCPI relève de la plus-value immobilière exonérée ; Bricks est
  // traité comme un revenu du capital à la flat taxe.
  return { tax: defaultTaxRate(category, envelope), taxableGain: category !== 'SCPI' };
}
export function simulationDefaults(data: Portfolio, market: MarketData) {
  const live = livePositions(currentSnapshot(data), market);
  const positions: SimulationDefault[] = live.positions.map(p => ({
    name: `${p.name}${p.envelope ? ` · ${p.envelope}` : ''}`, amount: p.amount,
    sourcePositionId: p.id,
    displayGroup: p.category,
    ...rates(p.category, live.categoryRates[p.category] ?? p.rate),
    ...taxes(p.category, p.envelope),
  }));
  const categories: SimulationDefault[] = [...new Set([...live.positions.map(p => p.category), ...Object.keys(data.allocationTarget ?? {})])].map(category => {
    const held = live.positions.filter(p => p.category === category);
    const amount = held.reduce((sum, p) => sum + p.amount, 0);
    const rate = live.categoryRates[category] ?? (amount ? held.reduce((sum, p) => sum + p.amount * p.rate, 0) / amount : 0);
    // Une catégorie cible reprend le taux effectif pondéré des enveloppes détenues
    // (PEA, PEE, CTO…), pas un CTO par défaut qui surestimerait l’impôt.
    const tax = weightedTaxRate(category, held) ?? defaultTaxRate(category, 'Direct');
    return { name: category, amount, sourceCategory: category, ...rates(category, rate),
      tax, taxableGain: category !== 'SCPI' };
  });
  return { positions, categories, warnings: live.warnings };
}
function matchDefault(line: SimulationLine, defaults: ReturnType<typeof simulationDefaults>) {
  if (line.sourcePositionId) return defaults.positions.filter(p => p.sourcePositionId === line.sourcePositionId);
  if (line.sourceCategory) return defaults.categories.filter(p => p.sourceCategory === line.sourceCategory);
  return [...defaults.positions, ...defaults.categories].filter(p => p.name === line.name);
}
// L’action est explicite : les simulations enregistrées restent indépendantes
// du marché. Les allocations, versements et choix de réinvestissement sont conservés.
export function refreshSimulationRates(lines: SimulationLine[], defaults: ReturnType<typeof simulationDefaults>) {
  let updated = 0;
  const next = lines.map(line => {
    const matches = matchDefault(line, defaults);
    if (matches.length !== 1) return line;
    updated++;
    const source = matches[0];
    return { ...line, growth: source.growth, income: source.income,
      sourcePositionId: source.sourcePositionId, sourceCategory: source.sourceCategory };
  });
  return { lines: next, updated };
}
// Ne remplace que la fiscalité des lignes reconnues, sans changer les taux
// saisis ni les allocations : la ligne reste éditable après l’opération.
export function refreshTaxRates(lines: SimulationLine[], defaults: ReturnType<typeof simulationDefaults>) {
  let updated = 0;
  const next = lines.map(line => {
    const matches = matchDefault(line, defaults);
    if (matches.length !== 1) return line;
    updated++;
    return { ...line, tax: matches[0].tax, taxableGain: matches[0].taxableGain };
  });
  return { lines: next, updated };
}
