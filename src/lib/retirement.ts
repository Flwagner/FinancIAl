import type { ProjectionPoint, SimulationLine } from './projection';

export const defaultRetirement = { years: 30 };

// Un taux constant ne peut pas aplatir toutes les trajectoires multi-poches.
// Minimiser le pire écart au capital initial aux échéances annuelles, plutôt
// que de ne viser que le capital final. Chaque capital décroît avec le retrait :
// le meilleur compromis équilibre l'excédent maximal et le déficit maximal.
export function stableRetirementRate(
  start: Pick<ProjectionPoint, 'balances' | 'basis'>,
  lines: SimulationLine[],
  years: number,
  options: { inflation?: number; accumulationYears?: number } = {},
): { rate: number; deviation: number } | null {
  const initial = projectRetirement(start, lines, 0, years, options)[0].capital;
  if (!initial) return null;
  const extremes = (rate: number) => {
    const changes = projectRetirement(start, lines, rate, years, options).map(p => (p.capital / initial - 1) * 100);
    return { surplus: Math.max(0, ...changes), deficit: Math.max(0, ...changes.map(v => -v)) };
  };
  let low = 0, high = 100;
  for (let i = 0; i < 45; i++) {
    const mid = (low + high) / 2;
    const { surplus, deficit } = extremes(mid);
    if (surplus > deficit) low = mid;
    else high = mid;
  }
  // Comparer les deux dixièmes voisins : le meilleur taux affichable n'est
  // pas forcément l'arrondi arithmétique du meilleur taux à pleine précision.
  const tenth = (low + high) / 2 * 10;
  const candidates = [Math.floor(tenth), Math.ceil(tenth)].map(value => {
    const rate = Math.min(100, Math.max(0, value / 10));
    const { surplus, deficit } = extremes(rate);
    return { rate, deviation: Math.max(surplus, deficit) };
  });
  return candidates.reduce((best, candidate) => candidate.deviation < best.deviation ? candidate : best);
}

export type RetirementPoint = {
  year: number; capital: number; monthlyIncome: number; monthlyBeforeSaleTax: number; taxes: number;
};
// Au départ, afficher la rente estimée de la première année plutôt qu’un faux
// revenu nul (le point initial du moteur ne contient encore aucun flux payé).
export function retirementChartPoints(points: RetirementPoint[]): RetirementPoint[] {
  return points.map((point, i) => i === 0 ? { ...point, monthlyIncome: points[1]?.monthlyIncome ?? 0 } : point);
}

// Capital et prix de revient nominaux issus de l’accumulation, sans liquidation
// fictive. Le budget annuel est figé au début de l’année puis payé sur 12 mois.
// Revenus nets d’abord, cessions proportionnelles ensuite ; tout excédent est
// réinvesti sur sa poche. Les choix d’épargne/réinvestissement de l’accumulation
// ne s’appliquent donc pas à cette phase, sans modifier le scénario source.
export function projectRetirement(
  start: Pick<ProjectionPoint, 'balances' | 'basis'>,
  lines: SimulationLine[],
  rate: number,
  years: number,
  options: { inflation?: number; accumulationYears?: number } = {},
): RetirementPoint[] {
  const inflation = options.inflation ?? 0;
  const accumulationYears = options.accumulationYears ?? 0;
  if (!Number.isFinite(rate) || rate < 0 || rate > 100
    || !Number.isInteger(years) || years < 1 || years > 50
    || !Number.isFinite(inflation) || inflation < 0 || inflation > 20
    || !Number.isInteger(accumulationYears) || accumulationYears < 0
    || !lines.length || lines.length !== start.balances.length || lines.length !== start.basis.length
    || [...start.balances, ...start.basis].some(v => !Number.isFinite(v) || v < 0)
    || lines.some(l => !Number.isFinite(l.growth) || l.growth < -100 || l.growth > 100
      || !Number.isFinite(l.income) || l.income < 0 || l.income > 100
      || !Number.isFinite(l.tax ?? 0) || (l.tax ?? 0) < 0 || (l.tax ?? 0) > 100)) {
    throw new Error('Paramètres de rente invalides.');
  }
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  let balances = [...start.balances], basis = [...start.basis];
  const deflator = (year: number) => (1 + inflation / 100) ** (accumulationYears + year);
  const points: RetirementPoint[] = [{
    year: 0, capital: sum(balances) / deflator(0), monthlyIncome: 0, monthlyBeforeSaleTax: 0, taxes: 0,
  }];
  for (let year = 1; year <= years; year++) {
    const monthlyBudget = sum(balances) * rate / 1200;
    let netPaid = 0, grossPaid = 0, taxes = 0;
    for (let month = 1; month <= 12; month++) {
      const d = deflator(year - 1 + month / 12);
      const incomes = balances.map((balance, i) => {
        const gross = balance * lines[i].income / 1200;
        const tax = gross * (lines[i].tax ?? 0) / 100;
        taxes += tax / d;
        return gross - tax;
      });
      balances = balances.map((balance, i) => balance * (1 + lines[i].growth / 100) ** (1 / 12));
      const availableIncome = sum(incomes);
      const usedIncome = Math.min(monthlyBudget, availableIncome);
      balances = balances.map((balance, i) => {
        const reinvested = availableIncome ? incomes[i] * (1 - usedIncome / availableIncome) : 0;
        basis[i] += reinvested;
        return balance + reinvested;
      });
      const availableCapital = sum(balances);
      const sale = Math.min(Math.max(0, monthlyBudget - usedIncome), availableCapital);
      let saleTax = 0;
      balances = balances.map((balance, i) => {
        const sold = availableCapital ? sale * balance / availableCapital : 0;
        const fraction = balance ? sold / balance : 0;
        saleTax += Math.max(0, balance - basis[i]) * fraction
          * (lines[i].taxableGain === false ? 0 : (lines[i].tax ?? 0) / 100);
        basis[i] *= 1 - fraction;
        return Math.max(0, balance - sold);
      });
      grossPaid += (usedIncome + sale) / d;
      netPaid += (usedIncome + sale - saleTax) / d;
      taxes += saleTax / d;
    }
    points.push({
      year, capital: sum(balances) / deflator(year),
      monthlyIncome: netPaid / 12, monthlyBeforeSaleTax: grossPaid / 12, taxes,
    });
  }
  return points;
}
