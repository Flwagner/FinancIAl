import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parseHTML } from 'linkedom';
import RetirementSimulation from '../src/components/RetirementSimulation';
import { projectScenario, type Scenario } from '../src/lib/projection';
import { euro } from '../src/lib/portfolio';

const scenario: Scenario = { id: 's', name: 'Mon scénario', capital: 100000, monthly: 0, redirect: 0,
  lines: [{ id: 'l', name: 'Livret', allocation: 100, investmentWeight: 100, growth: 0, income: 0, reinvest: true }] };
function render(capital = 100000, rate = 5) {
  const start = projectScenario({ ...scenario, capital }, 20).at(-1)!;
  return parseHTML(renderToStaticMarkup(createElement(RetirementSimulation, {
    start, lines: scenario.lines, rate, years: 10, accumulationYears: 20,
    inflation: 0, taxEnabled: false, scenarioName: scenario.name, startAge: 62, onChange: () => {},
  }))).document;
}
test('bloc rente : vrais calculs rendus, champs accessibles et baisse du capital annoncée', () => {
  const doc = render();
  assert.equal(doc.querySelector('h2')?.textContent, 'Calcul de rente');
  assert.equal(doc.querySelector('h2')?.parentElement?.className, 'sim-result-heading');
  assert.equal(doc.querySelector('.sim-retirement h2'), null);
  assert.equal(doc.querySelector('.sim-retirement')?.previousElementSibling?.querySelector('h2')?.id, 'sim-retirement-title');
  assert.match(doc.querySelector('.panel-heading p')!.textContent, /Mon scénario · départ dans 20 ans · à 62 ans/);
  assert.equal(doc.querySelector('[aria-label="Taux de retrait annuel"]')?.getAttribute('value'), '5');
  assert.equal(doc.querySelector('[aria-label="Durée de rente"]')?.getAttribute('value'), '10');
  const amounts = [...doc.querySelectorAll('.metric strong')].map(e => e.textContent);
  assert.deepEqual([...doc.querySelectorAll('.metric strong')].map(e => e.className), ['lime', 'lime', '']);
  assert.deepEqual(amounts, [euro(5000 / 12), euro(100000 * .95 ** 9 * .05 / 12), euro(100000 * .95 ** 10)]);
  assert.match(doc.querySelector('[role="status"]')!.textContent, /Capital de départ entamé/);
  assert.match(doc.querySelector('[role="img"]')!.getAttribute('aria-label')!, /Évolution du capital pendant 10 ans de rente/);
  assert.match(doc.querySelector('[role="img"]')!.getAttribute('aria-label')!, /Rente mensuelle : de/);
  assert.equal(doc.querySelector('.sim-retirement-axis-labels')!.textContent, 'Capital (€)Rente (€/mois)');
  assert.match(doc.querySelector('.stock-disclaimer')!.textContent, /ne garantit ni le maintien du capital/);
});
test('capital nul et retrait nul : aucun montant non fini et diagnostic adapté', () => {
  const empty = render(0);
  assert.match(empty.querySelector('[role="status"]')!.textContent, /Aucun capital disponible/);
  assert.deepEqual([...empty.querySelectorAll('.metric strong')].map(e => e.textContent), Array(3).fill(euro(0)));
  const noWithdrawal = render(100000, 0);
  assert.match(noWithdrawal.querySelector('[role="status"]')!.textContent, /Capital de départ préservé/);
  assert.doesNotMatch(empty.toString() + noWithdrawal.toString(), /NaN|Infinity/);
});
