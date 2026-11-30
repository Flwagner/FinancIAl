import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashForTab, tabFromHash, type AppTab } from '../src/lib/navigation';

const routes: [AppTab, string][] = [
  ['dashboard', '#dashboard'],
  ['stocks', '#actions'],
  ['scpi', '#scpi'],
  ['simulation', '#simulation'],
  ['editor', '#settings'],
];

test('chaque onglet utilise le fragment public attendu et peut être restauré depuis son URL', () => {
  for (const [tab, hash] of routes) {
    assert.equal(hashForTab(tab), hash);
    assert.equal(tabFromHash(hash), tab);
    assert.equal(tabFromHash(hashForTab(tab)), tab);
  }
  assert.equal(new Set(routes.map(([tab]) => hashForTab(tab))).size, routes.length);
});

test('URL sans fragment ou fragment inconnu : retour à la vue d’ensemble', () => {
  for (const hash of ['', '#', '#inconnu', '#stocks', '#editor', '#__proto__', '#constructor', '#%73imulation']) {
    assert.equal(tabFromHash(hash), 'dashboard');
  }
});
