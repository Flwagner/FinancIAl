import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultSimulationSettings, parseSimulationDraft, parseSimulationSettings, resolveSimulationDraft, simulationFingerprint } from '../src/lib/simulation-storage';
import type { Scenario } from '../src/lib/projection';

const scenario = (name = 'Portefeuille'): Scenario => ({
  id: 's', name, capital: 10000, monthly: 100, redirect: 50,
  lines: [{ id: 'line', name: 'Actions', allocation: 100, investmentWeight: 100, growth: 7, income: 0, reinvest: true }],
});
const settings = { inflation: 2.5, inflationEnabled: true, taxEnabled: true };
test('réglages rente conservés dans les brouillons et sensibles aux empreintes, anciens réglages inchangés', () => {
  const next = { ...settings, retirement: { rate: 4.5, years: 40 } };
  assert.deepEqual(parseSimulationSettings(next), next);
  const draft = { scenarios: [scenario()], base: null, horizon: 20, settings: next };
  assert.deepEqual(parseSimulationDraft(JSON.stringify(draft)), draft);
  assert.notEqual(simulationFingerprint(draft.scenarios, 20, next), simulationFingerprint(draft.scenarios, 20, settings));
  assert.deepEqual(parseSimulationSettings(settings), settings);
  for (const retirement of [null, [], { rate: -1, years: 30 }, { rate: 101, years: 30 },
    { rate: 5, years: 0 }, { rate: 5, years: 51 }, { rate: 5, years: 3.5 }, { rate: NaN, years: 30 }]) {
    assert.equal(parseSimulationSettings({ ...settings, retirement }), null);
  }
});
test('sans stockage local, un autre appareil charge les scénarios, l’horizon et les réglages en base', () => {
  const cloud = [scenario()];
  const result = resolveSimulationDraft(cloud, null, null, 30, settings);
  assert.deepEqual(result.workspace, { scenarios: cloud, horizon: 30, settings });
  assert.equal(result.recovery, null);
});
test('migration des simulations locales existantes sans écriture en base', () => {
  const legacy = [scenario()];
  const result = resolveSimulationDraft(null, null, legacy);
  assert.deepEqual(result.workspace, { scenarios: legacy, horizon: 20, settings: defaultSimulationSettings });
  assert.equal(result.recovery, null);
  assert.deepEqual(parseSimulationDraft(JSON.stringify({ scenarios: legacy, base: null })),
    { scenarios: legacy, base: null, horizon: 20, settings: defaultSimulationSettings });
});
test('un ancien brouillon sans réglages retombe sur les valeurs par défaut', () => {
  assert.deepEqual(parseSimulationSettings(undefined), defaultSimulationSettings);
  const draft = parseSimulationDraft(JSON.stringify({ scenarios: [scenario()], base: null, horizon: 12 }));
  assert.deepEqual(draft?.settings, defaultSimulationSettings);
  assert.equal(draft?.horizon, 12);
});
test('un brouillon non enregistré, son horizon et ses réglages sont conservés si la base n’a pas changé', () => {
  const cloud = [scenario()];
  const local = [scenario('Mon brouillon')];
  const draft = { scenarios: local, horizon: 15, settings, base: simulationFingerprint(cloud) };
  assert.deepEqual(resolveSimulationDraft(cloud, draft, null).workspace, { scenarios: local, horizon: 15, settings });
  assert.deepEqual(parseSimulationDraft(JSON.stringify(draft)), draft);
});
test('une sauvegarde plus récente d’un autre appareil prime, sans perdre le brouillon local', () => {
  const old = [scenario('Ancien')], cloud = [scenario('Nouveau sur téléphone')], local = [scenario('Brouillon ordinateur')];
  const draft = { scenarios: local, horizon: 10, settings, base: simulationFingerprint(old) };
  const result = resolveSimulationDraft(cloud, draft, null, 30);
  assert.deepEqual(result.workspace, { scenarios: cloud, horizon: 30, settings: defaultSimulationSettings });
  assert.deepEqual(result.recovery, { scenarios: local, horizon: 10, settings });
});
test('un ancien cache déjà enregistré ne déclenche pas de faux brouillon à restaurer', () => {
  const old = [scenario('Ancien')], cloud = [scenario('Nouveau')];
  const draft = { scenarios: old, horizon: 20, settings: defaultSimulationSettings, base: simulationFingerprint(old) };
  assert.equal(resolveSimulationDraft(cloud, draft, null).recovery, null);
});
test('ignorer une récupération masque le même brouillon après rechargement sans modifier les scénarios', () => {
  const cloud = [scenario('En base')];
  const draft = { scenarios: [scenario('Brouillon')], horizon: 10, settings, base: simulationFingerprint([scenario('Ancien')]) };
  const before = structuredClone({ cloud, draft });
  const dismissed = simulationFingerprint(draft.scenarios, draft.horizon, draft.settings);
  for (let reload = 0; reload < 2; reload++) {
    const result = resolveSimulationDraft(cloud, draft, null, 30, defaultSimulationSettings, dismissed);
    assert.equal(result.recovery, null);
    assert.deepEqual(result.workspace, { scenarios: cloud, horizon: 30, settings: defaultSimulationSettings });
  }
  assert.deepEqual({ cloud, draft }, before);
  assert.ok(resolveSimulationDraft(cloud, draft, null).recovery, 'le brouillon conservé reste récupérable sans le marqueur');
});
test('ignorer un brouillon ne masque pas les autres conflits ni les modifications de son horizon ou de ses réglages', () => {
  const cloud = [scenario('En base')];
  const draft = { scenarios: [scenario('Brouillon')], horizon: 10, settings, base: null };
  const dismissed = simulationFingerprint(draft.scenarios, draft.horizon, draft.settings);
  for (const next of [
    { ...draft, scenarios: [scenario('Autre brouillon')] },
    { ...draft, horizon: 15 },
    { ...draft, settings: { ...settings, inflation: 3 } },
  ]) {
    assert.deepEqual(resolveSimulationDraft(cloud, next, null, 20, defaultSimulationSettings, dismissed).recovery,
      { scenarios: next.scenarios, horizon: next.horizon, settings: next.settings });
  }
  assert.ok(resolveSimulationDraft(cloud, draft, null, 20, defaultSimulationSettings, 'invalide').recovery);
});
test('un ancien brouillon ignoré ne bloque pas le chargement local en absence de version en base', () => {
  const draft = { scenarios: [scenario()], horizon: 10, settings, base: null };
  const dismissed = simulationFingerprint(draft.scenarios, draft.horizon, draft.settings);
  assert.deepEqual(resolveSimulationDraft(null, draft, null, 20, defaultSimulationSettings, dismissed).workspace,
    { scenarios: draft.scenarios, horizon: 10, settings });
});
test('empreinte stable malgré l’ordre des clés JSONB, sensible aux scénarios, à l’horizon et aux réglages', () => {
  const value = [scenario()];
  const reordered = JSON.parse(JSON.stringify(value, (_key, v) => v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).reverse()) : v));
  assert.equal(simulationFingerprint(value), simulationFingerprint(reordered));
  assert.notEqual(simulationFingerprint(value, 20), simulationFingerprint(value, 30));
  assert.notEqual(simulationFingerprint(value), simulationFingerprint([scenario('Autre')]));
  assert.notEqual(simulationFingerprint(value, 20, defaultSimulationSettings),
    simulationFingerprint(value, 20, { ...defaultSimulationSettings, inflation: 3 }));
  assert.notEqual(simulationFingerprint(value, 20, defaultSimulationSettings),
    simulationFingerprint(value, 20, { ...defaultSimulationSettings, taxEnabled: true }));
});
test('stockage corrompu, scénarios invalides, réglages invalides et horizons impossibles ignorés', () => {
  for (const raw of [null, '', 'bad', 'null', '{}', '{"scenarios":[],"base":null,"horizon":20}',
    JSON.stringify({ scenarios: [scenario()], base: 42, horizon: 20 }),
    JSON.stringify({ scenarios: [scenario()], base: null, horizon: 31 }),
    JSON.stringify({ scenarios: [scenario()], base: null, horizon: 20, settings: { inflation: -1, inflationEnabled: true, taxEnabled: true } }),
    JSON.stringify({ scenarios: [scenario()], base: null, horizon: 20, settings: { inflation: 21, inflationEnabled: true, taxEnabled: true } }),
    JSON.stringify({ scenarios: [scenario()], base: null, horizon: 20, settings: { inflation: 2, inflationEnabled: 'oui', taxEnabled: true } }),
    JSON.stringify({ scenarios: [scenario()], base: null, horizon: 20, settings: 'oui' })]) {
    assert.equal(parseSimulationDraft(raw), null);
  }
  assert.equal(parseSimulationSettings({ inflation: NaN, inflationEnabled: true, taxEnabled: true }), null);
});
