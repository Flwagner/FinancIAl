import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectScenario, scenarioErrors, type Scenario } from '../src/lib/projection';
import { projectGroupedScenario } from '../src/lib/simulation-groups';
import { referenceProjection } from './helpers/projection-oracle';

const near = (actual: number, expected: number, label = '') =>
  assert.ok(Math.abs(actual - expected) < 1e-6, `${label} ${actual} ≠ ${expected}`);
const base = (patch: Partial<Scenario> = {}): Scenario => ({
  id: 's', name: 'Test', capital: 10000, monthly: 0, redirect: 0,
  lines: [{ id: 'l', name: 'Actions', allocation: 100, investmentWeight: 100, growth: 0, income: 0, reinvest: true }],
  ...patch,
});
const defaults = { positions: [], categories: [], warnings: [] };

test('revenus taxés chaque année : le net est consommé, l’impôt sort du patrimoine', () => {
  const s = base(); s.lines[0].income = 6; s.lines[0].reinvest = false; s.lines[0].tax = 40;
  const end = projectScenario(s, 1)[1];
  near(end.distributions, 600);
  near(end.taxes, 240);
  near(end.redirected, 0);
  near(end.consumed, 360);
  near(end.total, 10000);
  near(end.taxes + end.consumed + end.redirected, end.distributions, 'invariant revenus');
  near(end.gains, 0);
});

test('la redirection s’applique au revenu net d’impôt', () => {
  const s = base(); s.lines[0].income = 6; s.lines[0].reinvest = false; s.lines[0].tax = 40; s.redirect = 50;
  const end = projectScenario(s, 1)[1];
  near(end.redirected, (end.distributions - end.taxes) * .5);
  near(end.consumed, (end.distributions - end.taxes) * .5);
  near(end.redirected + end.consumed + end.taxes, end.distributions);
});

test('réinvestissement local et redirection totale ont les mêmes soldes et impôts', () => {
  const s = base({ monthly: 125, redirect: 100 });
  Object.assign(s.lines[0], { income: 6, growth: 3, tax: 40 });
  const local = projectScenario(s, 20);
  const redirected = projectScenario({ ...s, lines: [{ ...s.lines[0], reinvest: false }] }, 20);
  for (let year = 0; year <= 20; year++) {
    near(local[year].total, redirected[year].total);
    near(local[year].taxes, redirected[year].taxes);
    near(local[year].exitTax, redirected[year].exitTax);
    near(local[year].distributedTaxes, 0);
    near(redirected[year].distributedTaxes, redirected[year].taxes);
    near(local[year].consumed, 0);
    near(redirected[year].consumed, 0);
  }
});

test('revenus mixtes : total fiscal complet sans déduire deux fois l’impôt de la consommation', () => {
  const s = base({ monthly: 100, redirect: 25, lines: [
    { id: 'r', name: 'Réinvestis', allocation: 50, investmentWeight: 100, growth: 0, income: 6, reinvest: true, tax: 40 },
    { id: 'd', name: 'Distribués', allocation: 50, investmentWeight: 0, growth: 0, income: 8, reinvest: false, tax: 25 },
  ] });
  const end = projectScenario(s, 1)[1];
  const netMonthlyRate = .06 * .6 / 12;
  const additions = 100 + 5000 * .08 * .75 / 12 * .25;
  const expectedReinvestedBalance = 5000 * (1 + netMonthlyRate) ** 12
    + additions * ((1 + netMonthlyRate) ** 12 - 1) / netMonthlyRate;
  const reinvestedIncome = expectedReinvestedBalance - 5000 - additions * 12;
  near(end.balances[0], expectedReinvestedBalance);
  near(end.distributions, 400);
  near(end.distributedTaxes, 100);
  near(end.taxes, 100 + reinvestedIncome * .4 / .6);
  near(end.redirected, 75);
  near(end.consumed, 225);
  near(end.distributions, end.distributedTaxes + end.redirected + end.consumed);
  near(end.netTotal, end.total, 'revenus déjà imposés, pas de plus-value');
});

test('un impôt de 100 % sur les revenus réinvestis est compté sans toucher au capital', () => {
  const s = base();
  Object.assign(s.lines[0], { income: 6, tax: 100 });
  const end = projectScenario(s, 1)[1];
  near(end.taxes, 600);
  near(end.distributedTaxes, 0);
  near(end.distributions, 0);
  near(end.total, s.capital);
  near(end.consumed, 0);
  near(end.exitTax, 0);
});

test('revenus réinvestis nets de fiscalité, puis prix de revient mis à jour', () => {
  const s = base(); s.lines[0].income = 6; s.lines[0].reinvest = true; s.lines[0].tax = 40;
  const end = projectScenario(s, 1)[1];
  const monthly = .036 / 12;
  near(end.total, 10000 * (1 + monthly) ** 12);
  // L’impôt est compté même sans revenu encaissé hors de la poche.
  near(end.taxes, (end.total - s.capital) * .4 / .6);
  near(end.distributedTaxes, 0);
  near(end.distributions, 0);
  near(end.consumed, 0);
  near(end.redirected, 0);
  assert.ok(end.total < 10000 * 1.005 ** 12, 'la fiscalité réduit bien le rendement réinvesti');
  near(end.exitTax, 0, 'les revenus déjà imposés ne sont pas retaxés à la sortie');
});

test('la plus-value est taxée à la sortie, sur le gain et jamais sur le capital', () => {
  const s = base(); s.lines[0].growth = 10; s.lines[0].tax = 30;
  const end = projectScenario(s, 1)[1];
  near(end.total, 11000);
  near(end.taxes, 0);
  near(end.exitTax, 300);
  near(end.netTotal, 10700);
  near(end.netTotal, end.total - end.exitTax);
  near(end.netBalances[0], 10700);
});

test('une perte ne génère ni impôt ni crédit d’impôt', () => {
  const s = base(); s.lines[0].growth = -10; s.lines[0].tax = 30;
  const end = projectScenario(s, 1)[1];
  near(end.total, 9000);
  near(end.exitTax, 0);
  near(end.netTotal, 9000);
});

test('les versements ne sont jamais imposés, même à taux maximal', () => {
  const s = base({ capital: 0, monthly: 100 }); s.lines[0].tax = 30;
  const end = projectScenario(s, 1)[1];
  near(end.total, 1200);
  near(end.contributions, 1200);
  near(end.exitTax, 0);
});

test('une fiscalité de 100 % absorbe les revenus sans toucher au capital', () => {
  const s = base(); s.lines[0].income = 6; s.lines[0].reinvest = false; s.lines[0].tax = 100;
  const end = projectScenario(s, 1)[1];
  near(end.total, 10000);
  near(end.taxes, end.distributions);
  near(end.consumed, 0);
  near(end.redirected, 0);
});

test('une plus-value exonérée (SCPI, Bricks) n’est jamais taxée à la sortie', () => {
  const s = base(); s.lines[0].growth = 10; s.lines[0].tax = 30; s.lines[0].taxableGain = false;
  const end = projectScenario(s, 1)[1];
  near(end.exitTax, 0);
  near(end.netTotal, 11000);
});

test('sans taux renseigné, le moteur reste identique à l’oracle', () => {
  const s = base({ monthly: 100 }); s.lines[0].growth = 7;
  const plan = { capital: 10000, monthly: 100, redirect: 0, pockets: [
    { name: 'Actions', allocation: 100, investmentWeight: 100, growth: 7, income: 0, reinvest: true },
  ] };
  near(projectScenario(s, 20)[20].total, referenceProjection(plan, 20).total);
  near(projectScenario(s, 20)[20].taxes, 0);
  near(projectScenario(s, 20)[20].exitTax, 0);
});

test('taux hors bornes refusés par la validation des scénarios', () => {
  const s = base(); s.lines[0].tax = 101;
  assert.ok(scenarioErrors(s).length);
  s.lines[0].tax = -1;
  assert.ok(scenarioErrors(s).length);
  s.lines[0].tax = NaN;
  assert.ok(scenarioErrors(s).length);
});

test('le regroupement applique le taux de la poche et la case fiscalité le neutralise', () => {
  const lines = [
    { id: 'scpi', name: 'SCPI', sourceCategory: 'SCPI', allocation: 50, investmentWeight: 50, growth: 0, income: 6, reinvest: false, tax: 40 },
    { id: 'actions', name: 'Actions', sourceCategory: 'Actions', allocation: 50, investmentWeight: 50, growth: 8, income: 0, reinvest: true, tax: 20 },
  ];
  const scenario: Scenario = { id: 's', name: 'Test', capital: 10000, monthly: 0, redirect: 0, lines };
  const taxed = projectGroupedScenario(scenario, 1, defaults);
  const untaxed = projectGroupedScenario(scenario, 1, defaults, { tax: false });
  assert.ok(taxed[1].taxes > 0);
  assert.equal(untaxed[1].taxes, 0);
  near(taxed[1].distributions, untaxed[1].distributions);
  near(taxed[1].taxes, taxed[1].distributions * .4);
  near(taxed[1].consumed, untaxed[1].consumed - taxed[1].taxes);
  assert.ok(taxed[1].netTotal < untaxed[1].netTotal, 'l’impôt de sortie réduit la valorisation nette');
  near(taxed[1].exitTax, Math.max(0, taxed[1].balances[1] - 5000) * .2);
});
