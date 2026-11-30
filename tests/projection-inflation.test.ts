import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectScenario, type Scenario } from '../src/lib/projection';

const near = (actual: number, expected: number, label = '') =>
  assert.ok(Math.abs(actual - expected) < 1e-6, `${label} ${actual} ≠ ${expected}`);
const base = (): Scenario => ({
  id: 's', name: 'Test', capital: 10000, monthly: 0, redirect: 0,
  lines: [{ id: 'l', name: 'Actions', allocation: 100, investmentWeight: 100, growth: 7, income: 0, reinvest: true }],
});

test('inflation 0 : identité stricte avec la projection nominale', () => {
  const nominal = projectScenario(base(), 20);
  const zero = projectScenario(base(), 20, { inflation: 0 });
  assert.deepEqual(zero, nominal);
});

test('les stocks sont divisés par (1+i)^année, gains compris', () => {
  const nominal = projectScenario(base(), 20)[20];
  const real = projectScenario(base(), 20, { inflation: 2 })[20];
  const factor = 1.02 ** 20;
  near(real.total, nominal.total / factor);
  near(real.invested, nominal.invested / factor);
  near(real.balances[0], nominal.balances[0] / factor);
  near(real.annualIncome, nominal.annualIncome / factor);
  near(real.gains, real.total - real.contributions);
});

test('les apports réels suivent la formule fermée de la somme actualisée', () => {
  const capital = 10000, monthly = 200, i = .02, years = 20;
  const scenario = base(); scenario.monthly = monthly;
  const expected = capital + monthly * ((1 - (1 + i) ** -years) / ((1 + i) ** (1 / 12) - 1));
  const end = projectScenario(scenario, years, { inflation: 2 })[years];
  near(end.contributions, expected);
});

test('les flux cumulés réels sont actualisés mois par mois, pas en fin d’année', () => {
  const scenario: Scenario = { id: 's', name: 'Test', capital: 10000, monthly: 0, redirect: 0,
    lines: [{ id: 'l', name: 'SCPI', allocation: 100, investmentWeight: 100, growth: 0, income: 6, reinvest: false }] };
  const end = projectScenario(scenario, 1, { inflation: 2 })[1];
  let expected = 0;
  for (let month = 1; month <= 12; month++) expected += 50 / 1.02 ** (month / 12);
  near(end.distributions, expected);
  near(end.consumed, expected);
  near(end.redirected, 0);
  near(end.taxes, 0);
  // Une actualisation en fin d'année donnerait 600 / 1,02 ; le mois par mois est plus exact.
  assert.ok(Math.abs(end.distributions - 600 / 1.02) > 1e-3);
});

test('redirection et consommation restent égales et l’invariant des revenus tient', () => {
  const scenario: Scenario = { id: 's', name: 'Test', capital: 10000, monthly: 0, redirect: 50,
    lines: [{ id: 'l', name: 'SCPI', allocation: 100, investmentWeight: 100, growth: 0, income: 6, reinvest: false }] };
  const end = projectScenario(scenario, 1, { inflation: 2 })[1];
  near(end.redirected, end.consumed);
  near(end.redirected + end.consumed + end.taxes, end.distributions);
});

test('l’impôt de sortie et le patrimoine net sont eux aussi exprimés en euros constants', () => {
  const scenario = base(); scenario.lines[0].growth = 8; scenario.lines[0].tax = 30;
  const nominal = projectScenario(scenario, 10)[10];
  const real = projectScenario(scenario, 10, { inflation: 2.5 })[10];
  const factor = 1.025 ** 10;
  near(real.exitTax, nominal.exitTax / factor);
  near(real.netTotal, nominal.netTotal / factor);
  near(real.netBalances[0], nominal.netBalances[0] / factor);
});

test('une inflation hors bornes est refusée', () => {
  for (const inflation of [-1, 21, NaN, Infinity]) {
    assert.throws(() => projectScenario(base(), 20, { inflation }), /Inflation/);
  }
});

test('inflation, versements et revenus mixtes : actualisation de tous les impôts au mois du paiement', () => {
  const s: Scenario = { id: 's', name: 'Mixte', capital: 10000, monthly: 150, redirect: 40, lines: [
    { id: 'r', name: 'Réinvestis', allocation: 60, investmentWeight: 100, growth: 4, income: 6, reinvest: true, tax: 30 },
    { id: 'd', name: 'Distribués', allocation: 40, investmentWeight: 0, growth: 0, income: 5, reinvest: false, tax: 20 },
  ] };
  const inflation = 2.5, years = 5;
  const nominal = projectScenario(s, years)[years];
  const real = projectScenario(s, years, { inflation })[years];
  const equivalentGrowth = ((1.04 ** (1 / 12) + .06 * .7 / 12) ** 12 - 1) * 100;
  const monthlyAddition = 150 + 4000 * .05 * .8 / 12 * .4;
  let expectedTaxes = 0, expectedDistributedTaxes = 0;
  for (let month = 1; month <= years * 12; month++) {
    // Solde de début de mois obtenu par une projection sans revenus ni fiscalité :
    // le taux équivalent capitalise le revenu net et les apports incluent la redirection.
    const rate = (1 + equivalentGrowth / 100) ** (1 / 12);
    const balance = 6000 * rate ** (month - 1)
      + monthlyAddition * (rate ** (month - 1) - 1) / (rate - 1);
    const d = (1 + inflation / 100) ** (month / 12);
    const distributedTax = 4000 * .05 / 12 * .2;
    expectedDistributedTaxes += distributedTax / d;
    expectedTaxes += (balance * .06 / 12 * .3 + distributedTax) / d;
  }
  near(real.taxes, expectedTaxes);
  near(real.distributedTaxes, expectedDistributedTaxes);
  near(real.distributions, real.distributedTaxes + real.redirected + real.consumed);
  assert.ok(real.taxes > real.distributedTaxes);
  near(real.total, nominal.total / 1.025 ** years);
  near(real.exitTax, nominal.exitTax / 1.025 ** years);
  near(real.netTotal, real.total - real.exitTax);
});
