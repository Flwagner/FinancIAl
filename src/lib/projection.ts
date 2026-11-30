export type SimulationLine = {
  id: string; name: string; allocation: number; growth: number; income: number;
  reinvest: boolean; investmentWeight: number;
  sourcePositionId?: string; sourceCategory?: string;
  displayGroup?: string;
  // Taux effectif d'imposition, appliqué aux revenus chaque année et à la
  // plus-value à la sortie. Absent = 0 (scénarios antérieurs à la fiscalité).
  tax?: number;
  // false = plus-value exonérée (SCPI et Bricks, plus-value immobilière).
  taxableGain?: boolean;
};
export type Scenario = {
  id: string; name: string; capital: number; monthly: number; redirect: number;
  lines: SimulationLine[];
};
export type ProjectionPoint = {
  year: number; invested: number; consumed: number; total: number; contributions: number;
  gains: number; annualIncome: number; distributions: number; redirected: number;
  balances: number[]; basis: number[];
  // Impôt cumulé sur tous les revenus (taxes), dont ceux encaissés hors de leur
  // poche (distributedTaxes), impôt de sortie et valorisation nette correspondante.
  taxes: number; distributedTaxes: number; exitTax: number; netTotal: number; netBalances: number[];
};
export type ProjectionOptions = { inflation?: number };
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
export function normalizeSimulationInputs(scenario: Scenario): Scenario {
  return { ...scenario, capital: Math.round(scenario.capital), monthly: Math.round(scenario.monthly),
    redirect: Number(scenario.redirect.toFixed(2)) };
}
export function scenarioErrors(s: Scenario): string[] {
  const errors: string[] = [];
  if (!s.name.trim()) errors.push('Donne un nom au scénario.');
  if (!Number.isFinite(s.capital) || s.capital < 0 || s.capital > 1e12) errors.push('Le capital doit être compris entre 0 et 1 000 milliards d’euros.');
  if (!Number.isFinite(s.monthly) || s.monthly < 0 || s.monthly > 1e9) errors.push('Le versement mensuel doit être compris entre 0 et 1 milliard d’euros.');
  if (!Number.isFinite(s.redirect) || s.redirect < 0 || s.redirect > 100) errors.push('La redirection des revenus doit être comprise entre 0 et 100 %.');
  if (!s.lines.length || s.lines.length > 100) errors.push('Ajoute entre 1 et 100 lignes.');
  if (new Set(s.lines.map(l => l.id)).size !== s.lines.length) errors.push('Les identifiants des lignes doivent être uniques.');
  if (s.lines.some(l => !l.name.trim() || typeof l.reinvest !== 'boolean'
    || ![l.allocation, l.growth, l.income, l.investmentWeight].every(Number.isFinite)
    || l.allocation < 0 || l.allocation > 100 || l.investmentWeight < 0 || l.investmentWeight > 100
    || l.growth < -100 || l.growth > 100 || l.income < 0 || l.income > 100
    || (l.tax !== undefined && (!Number.isFinite(l.tax) || l.tax < 0 || l.tax > 100)))) {
    errors.push('Chaque ligne doit avoir un nom, des répartitions de 0 à 100 %, une variation de −100 à 100 %, des revenus de 0 à 100 % et une fiscalité de 0 à 100 %.');
  }
  if (Math.abs(sum(s.lines.map(l => l.allocation)) - 100) > .011) errors.push('L’allocation initiale doit totaliser 100 %.');
  if (Math.abs(sum(s.lines.map(l => l.investmentWeight)) - 100) > .011) errors.push('La répartition des investissements libres doit totaliser 100 %.');
  return errors;
}
// Pas de frais ni de rééquilibrage.
// Revenus versés sur le capital de début de mois ; apports en fin de mois.
// La valeur et les revenus sont deux hypothèses distinctes : un ETF capitalisant
// utilise un rendement global dans growth, avec income = 0.
// Fiscalité : revenus taxés chaque année, plus-value taxée à la sortie sur le
// prix de revient ; l’impôt de sortie est une valorisation, jamais un prélèvement
// sur le capital composé.
// Inflation : le calcul reste nominal, puis chaque sortie est ramenée en euros
// constants (stocks à l’échéance, flux cumulés mois par mois).
export function projectScenario(s: Scenario, years = 20, options: ProjectionOptions = {}): ProjectionPoint[] {
  const errors = scenarioErrors(s);
  if (errors.length) throw new Error(errors.join(' '));
  if (!Number.isInteger(years) || years < 1 || years > 30) throw new Error('Horizon invalide.');
  const inflation = options.inflation ?? 0;
  if (!Number.isFinite(inflation) || inflation < 0 || inflation > 20) throw new Error('Inflation invalide.');
  const { capital, monthly, redirect } = normalizeSimulationInputs(s);
  // Tolérance de saisie pour les centièmes : normaliser le léger résidu
  // évite de créer/perdre du capital avec une somme affichée à 99,99 %.
  const allocationTotal = sum(s.lines.map(l => l.allocation));
  const investmentTotal = sum(s.lines.map(l => l.investmentWeight));
  const rate = (l: SimulationLine) => Math.min(100, Math.max(0, l.tax ?? 0));
  const gainRate = (l: SimulationLine) => l.taxableGain === false ? 0 : rate(l);
  let balances = s.lines.map(l => capital * l.allocation / allocationTotal);
  let basis = [...balances];
  let contributions = capital, distributions = 0, redirected = 0, taxes = 0, distributedTaxes = 0;
  // Flux cumulés en euros constants : accumulés mois par mois pour rester exacts.
  let realContributions = capital, realDistributions = 0, realRedirected = 0, realConsumed = 0, realTaxes = 0, realDistributedTaxes = 0;
  const points: ProjectionPoint[] = [];
  const deflator = (month: number) => Math.pow(1 + inflation / 100, month / 12);
  const point = (year: number) => {
    const invested = sum(balances);
    const exitTax = s.lines.reduce((total, l, i) =>
      total + Math.max(0, balances[i] - basis[i]) * gainRate(l) / 100, 0);
    const netBalances = balances.map((balance, i) =>
      balance - Math.max(0, balance - basis[i]) * gainRate(s.lines[i]) / 100);
    const netTotal = invested - exitTax;
    const annualIncome = sum(balances.map((balance, i) => balance * s.lines[i].income / 100));
    const consumed = distributions - redirected - distributedTaxes;
    const d = deflator(year * 12);
    points.push({
      year,
      invested: invested / d,
      consumed: inflation ? realConsumed : consumed,
      total: invested / d,
      contributions: inflation ? realContributions : contributions,
      gains: (inflation ? invested / d - realContributions : invested - contributions),
      annualIncome: annualIncome / d,
      distributions: inflation ? realDistributions : distributions,
      redirected: inflation ? realRedirected : redirected,
      balances: balances.map(balance => balance / d),
      basis: basis.map(value => value / d),
      taxes: inflation ? realTaxes : taxes,
      distributedTaxes: inflation ? realDistributedTaxes : distributedTaxes,
      exitTax: exitTax / d,
      netTotal: netTotal / d,
      netBalances: netBalances.map(balance => balance / d),
    });
  };
  point(0);
  for (let month = 1; month <= years * 12; month++) {
    const d = deflator(month);
    let grossPaid = 0, netPaid = 0, paidTax = 0, incomeTaxes = 0;
    balances = balances.map((balance, i) => {
      const l = s.lines[i];
      const income = balance * l.income / 1200;
      const incomeTax = Math.max(0, income) * rate(l) / 100;
      incomeTaxes += incomeTax;
      const netIncome = income - incomeTax;
      const growth = Math.pow(1 + l.growth / 100, 1 / 12);
      if (!l.reinvest) { grossPaid += income; netPaid += netIncome; paidTax += incomeTax; }
      // Les revenus réinvestis augmentent le prix de revient : ils ont déjà été
      // imposés l’année de leur versement et ne le seront pas une deuxième fois.
      if (l.reinvest) basis[i] += netIncome;
      return balance * growth + (l.reinvest ? netIncome : 0);
    });
    const reinjected = netPaid * (redirect / 100);
    distributions += grossPaid;
    // Tous les impôts sont comptés, y compris ceux déduits avant réinvestissement.
    taxes += incomeTaxes;
    distributedTaxes += paidTax;
    redirected += reinjected;
    realDistributions += grossPaid / d;
    realTaxes += incomeTaxes / d;
    realDistributedTaxes += paidTax / d;
    realRedirected += reinjected / d;
    realConsumed += (netPaid - reinjected) / d;
    // Les revenus non réinvestis sont consommés, jamais ajoutés au patrimoine.
    contributions += monthly;
    realContributions += monthly / d;
    balances = balances.map((b, i) => {
      const add = (monthly + reinjected) * s.lines[i].investmentWeight / investmentTotal;
      basis[i] += add;
      return b + add;
    });
    if (month % 12 === 0) point(month / 12);
  }
  return points;
}
// Lecture défensive : le stockage navigateur peut être ancien ou altéré.
export function parseScenarios(raw: string): Scenario[] | null {
  try {
    const value = JSON.parse(raw);
    if (!Array.isArray(value) || value.length < 1 || value.length > 3) return null;
    if (value.some(s => !s || typeof s.id !== 'string' || typeof s.name !== 'string'
      || !Array.isArray(s.lines) || s.lines.some((l: SimulationLine) => !l || typeof l.id !== 'string' || typeof l.name !== 'string')
      || scenarioErrors(s).length)) return null;
    if (new Set(value.map(s => s.id)).size !== value.length) return null;
    return value;
  } catch { return null; }
}
