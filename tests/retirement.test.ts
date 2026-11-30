import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectScenario, type SimulationLine, type Scenario } from '../src/lib/projection';
import { projectRetirement, retirementChartPoints } from '../src/lib/retirement';

const line = (patch: Partial<SimulationLine> = {}): SimulationLine => ({
  id: 'a', name: 'Poche', allocation: 100, investmentWeight: 100, growth: 0, income: 0, reinvest: true, ...patch,
});
const start = { balances: [100000], basis: [100000] };
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} ≠ ${expected}`);
test('courbe de rente : départ à la première rente estimée, flux suivants conservés sans mutation', () => {
  const points = projectRetirement(start, [line()], 5, 30);
  const snapshot = structuredClone(points);
  const chart = retirementChartPoints(points);
  near(chart[0].monthlyIncome, 5000 / 12);
  near(chart[0].capital, 100000);
  assert.deepEqual(chart.slice(1), points.slice(1));
  assert.deepEqual(points, snapshot);
  assert.deepEqual(retirementChartPoints([]), []);
});

test('5 % du capital restant est recalculé chaque année, sans épuisement artificiel', () => {
  const points = projectRetirement(start, [line()], 5, 30);
  assert.equal(points.length, 31);
  for (let year = 1; year <= 30; year++) {
    near(points[year].capital, 100000 * .95 ** year);
    near(points[year].monthlyIncome, 100000 * .95 ** (year - 1) * .05 / 12);
  }
});
test('les revenus financent le retrait sans double comptage : capital stable à 5 % de revenus et 5 % de retraits', () => {
  const points = projectRetirement(start, [line({ income: 5, reinvest: false })], 5, 30);
  for (const p of points.slice(1)) {
    near(p.capital, 100000);
    near(p.monthlyIncome, 5000 / 12);
  }
});
test('revenus excédentaires réinvestis, choix de réinvestissement de l’accumulation sans effet', () => {
  const a = projectRetirement(start, [line({ income: 10, reinvest: false })], 5, 10);
  const b = projectRetirement(start, [line({ income: 10, reinvest: true })], 5, 10);
  assert.deepEqual(a, b);
  assert.ok(a[1].capital > 105000);
  near(a[1].monthlyIncome, 5000 / 12);
});
test('fiscalité réelle des cessions : prix de revient hérité et réduit proportionnellement', () => {
  const points = projectRetirement({ balances: [200000], basis: [100000] }, [line({ tax: 30 })], 5, 2);
  near(points[1].capital, 190000);
  near(points[1].monthlyIncome, 8500 / 12);
  near(points[1].taxes, 1500);
  near(points[2].monthlyIncome, 8075 / 12);
  near(points[2].taxes, 1425);
});
test('revenus taxés une seule fois, aucune cession lorsque le revenu net finance le budget', () => {
  const points = projectRetirement(start, [line({ income: 10, tax: 50 })], 5, 2);
  near(points[2].capital, 100000);
  near(points[1].monthlyIncome, 5000 / 12);
  near(points[1].taxes, 5000);
});
test('exonération des plus-values et ventes sans imposition des moins-values', () => {
  for (const [basis, taxableGain] of [[50000, false], [150000, true]] as const) {
    const p = projectRetirement({ balances: [100000], basis: [basis] }, [line({ tax: 30, taxableGain })], 5, 1)[1];
    near(p.monthlyIncome, 5000 / 12);
    near(p.taxes, 0);
  }
});
test('les poches sont vendues proportionnellement et gardent leur fiscalité', () => {
  const p = projectRetirement({ balances: [50000, 50000], basis: [25000, 50000] },
    [line({ tax: 30 }), line({ id: 'b', tax: 50 })], 10, 1)[1];
  near(p.capital, 90000);
  near(p.monthlyIncome, 9250 / 12);
  near(p.taxes, 750);
});
test('inflation ancrée aujourd’hui, y compris les années d’accumulation et les flux mensuels', () => {
  const p = projectRetirement(start, [line()], 5, 2, { inflation: 2, accumulationYears: 20 });
  near(p[0].capital, 100000 / 1.02 ** 20);
  near(p[1].capital, 95000 / 1.02 ** 21);
  const realMonthly = Array.from({ length: 12 }, (_, m) => (5000 / 12) / 1.02 ** (20 + (m + 1) / 12));
  near(p[1].monthlyIncome, realMonthly.reduce((a, b) => a + b) / 12);
});
test('sans retrait tout reste investi ; capital nul, perte totale et retrait de 100 % restent bornés', () => {
  near(projectRetirement(start, [line({ growth: 5 })], 0, 1)[1].capital, 105000);
  const empty = projectRetirement({ balances: [0], basis: [0] }, [line()], 5, 50);
  assert.ok(empty.every(p => p.capital === 0 && p.monthlyIncome === 0));
  const crash = projectRetirement(start, [line({ growth: -100 })], 5, 2);
  assert.ok(crash.slice(1).every(p => p.capital === 0 && p.monthlyIncome === 0));
  const all = projectRetirement(start, [line()], 100, 2);
  near(all[1].capital, 0);
  near(all[1].monthlyIncome, 100000 / 12);
  assert.ok(all.every(p => p.capital >= 0 && p.monthlyIncome >= 0));
});
test('passage accumulation → rente conserve le capital, le prix de revient et les objets source', () => {
  const scenario: Scenario = { id: 's', name: 'Retraite', capital: 100000, monthly: 500, redirect: 100,
    lines: [line({ growth: 7, income: 2, tax: 30 })] };
  const snapshot = structuredClone(scenario);
  const accumulated = projectScenario(scenario, 20).at(-1)!;
  assert.ok(accumulated.basis[0] > 220000, 'apports et revenus déjà taxés inclus dans le prix de revient');
  const seed = structuredClone(accumulated);
  const p = projectRetirement(accumulated, scenario.lines, 5, 30);
  near(p[0].capital, accumulated.total);
  assert.deepEqual(scenario, snapshot);
  assert.deepEqual(accumulated, seed);
});
test('paramètres invalides rejetés, taux nul et horizons 1 à 50 acceptés', () => {
  for (const rate of [-1, 101, NaN, Infinity]) assert.throws(() => projectRetirement(start, [line()], rate, 30));
  for (const years of [0, 51, 1.5, NaN]) assert.throws(() => projectRetirement(start, [line()], 5, years));
  assert.throws(() => projectRetirement(start, [], 5, 30));
  assert.throws(() => projectRetirement(start, [line({ growth: -101 })], 5, 30));
  assert.throws(() => projectRetirement(start, [line()], 5, 30, { inflation: -1 }));
});
