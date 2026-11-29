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

test('revenus réinvestis nets de fiscalité, puis prix de revient mis à jour', () => {
  const s = base(); s.lines[0].income = 6; s.lines[0].reinvest = true; s.lines[0].tax = 40;
  const end = projectScenario(s, 1)[1];
  const monthly = .036 / 12;
  near(end.total, 10000 * (1 + monthly) ** 12);
  // L’impôt est prélevé sur le revenu avant réinvestissement : pas de distribution
  // au sens « revenus encaissés », mais un rendement net plus faible.
  near(end.taxes, 0);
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
