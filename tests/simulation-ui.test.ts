import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/components/Simulation.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/components/simulation.css', import.meta.url), 'utf8');
test('projection : patrimoine mis en avant en vert et gains cumulés neutres', () => {
  assert.match(source, /<strong className="lime">\{euro\(shown\(end\)\)\}<\/strong>/);
  assert.match(source, /Gains cumulés<\/div><strong>\{euro\(shown\(end\) - end\.contributions\)\}<\/strong>/);
});
test('bloc rente placé après les trajectoires d’accumulation, alimenté par le capital nominal et les mêmes poches', () => {
  assert.ok(source.indexOf('<RetirementSimulation') > source.indexOf('className="sim-summary"'));
  assert.match(source, /<h2>Projection dans le temps<\/h2>/);
  assert.match(source, /<h2>Evolution du patrimoine<\/h2>/);
  assert.ok(source.indexOf('<RetirementSimulation') > source.indexOf('Evolution du patrimoine'));
  assert.match(source, /start=\{nominalEnd\} lines=\{groupedProjectionScenario\(selected, defaults, settings\.taxEnabled\)\.lines\}/);
  assert.match(source, /onChange=\{retirement => commit\(scenarios, years, \{ \.\.\.settings, retirement \}\)\}/);
});

test('capital initial : import explicite du total actuel sans remplacer les autres paramètres', () => {
  assert.match(source, /const portfolioCapital = Math\.round\(defaults\.positions\.reduce\(\(total, position\) => total \+ position\.amount, 0\)\)/);
  assert.match(source, /aria-label="Importer le capital actuel du portefeuille"/);
  assert.match(source, /onClick=\{\(\) => update\(\{ capital: portfolioCapital \}\)\}/);
  assert.match(source, /title=\{`Importer le total actuel du portefeuille : \$\{euro\(portfolioCapital\)\}`\}/);
});

test('récupération : boutons regroupés avec un espacement compact', () => {
  assert.match(source, /className="sim-recovery-actions"><button[\s\S]*?>Restaurer le brouillon local<\/button><button[\s\S]*?>Ignorer<\/button><\/div>/);
  assert.match(css, /\.sim-recovery-actions\{display:flex;align-items:center;gap:8px;flex-wrap:wrap\}/);
});

test('simulation : hypothèses fiscales et distinction avant/après impôt de sortie explicites', () => {
  assert.match(source, /Fiscalité sur les gains futurs uniquement/);
  assert.match(source, /<b>Fiscalité :<\/b> sur les gains futurs uniquement\./);
  assert.match(source, /Les plus-values latentes déjà présentes aujourd’hui ne sont pas prises en compte/);
  assert.match(source, />Avant impôt de sortie<\/button>/);
  assert.match(source, />Net d’impôt de sortie<\/button>/);
  assert.match(source, /Les deux affichages tiennent déjà compte des impôts sur les revenus, y compris réinvestis/);
  assert.doesNotMatch(source, />Brut<\/button>|26,1/);
  assert.doesNotMatch(source, /<b>Assurance-vie :<\/b> taux proposé/);
});

test('simulation : le résumé compte tous les impôts mais les revenus encaissés ont leur propre ventilation', () => {
  assert.match(source, /euro\(end\.taxes \+ end\.exitTax\)/);
  assert.match(source, /euro\(end\.distributions - end\.distributedTaxes\)/);
  assert.match(source, /euro\(end\.taxes - end\.distributedTaxes\)/);
  assert.doesNotMatch(source, /end\.distributions - end\.taxes/);
});
