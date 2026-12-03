import assert from 'node:assert/strict';
import test from 'node:test';
import { euro, type Portfolio, type Position } from '../src/lib/portfolio';
import { portfolioContext } from '../src/lib/portfolio-context';

const now = new Date('2026-12-03T12:00:00Z');
const market = { returns: [], statuses: [] };
const positions: Position[] = [
  { id: 'hidden-stock-id', name: 'CGI', category: 'Actions', envelope: 'PEE', code: '', amount: 800, rate: 10 },
  { id: 'hidden-scpi-id', name: 'SCPI | Nord\n## Sud', category: 'SCPI', envelope: 'Direct', code: '', amount: 200, rate: 0, scpiRateUnavailable: true },
];
const data: Portfolio = {
  goals: { capital: 2000, annual: 240, monthly: 20 },
  updatedAt: '2026-12-02T18:00:00Z',
  birthDate: '2000-01-01',
  allocationTarget: { Actions: 60, SCPI: 40 },
  readings: [
    { id: 'actual', date: '2026-12-02', projected: false, kind: 'current', total: 1000, positions },
    { id: 'projected', date: '2027-01-01', projected: true, total: 9000, positions: [] },
  ],
  monthlySnapshots: [{ month: '2026-11', capturedAt: '2026-11-30T12:00:00Z', total: 880 }],
};

test('exporte les valorisations réelles et distingue les hypothèses, les taux manquants et les flux', () => {
  const markdown = portfolioContext(data, market, {}, now);
  assert.ok(markdown.includes(`Patrimoine actuel : ${euro(1000)} · variation depuis 2026-11 : ${euro(120)}`));
  assert.ok(markdown.includes('Rendement pondéré estimé : 8 %'));
  assert.ok(markdown.includes(`| Actions | ${euro(800)} | 80 % | 60 % | +20 pts |`));
  assert.ok(markdown.includes('Taux annuel de la poche Actions dans la Vue d’ensemble : 10 %'));
  assert.ok(markdown.includes('indice théorique à 30 % par an'));
  assert.match(markdown, /\| 1 an \| 30 % \| 100 % \|/);
  assert.match(markdown, /SCPI \\[|] Nord ## Sud/);
  assert.match(markdown, /revenus mensuels estimés : .*taux manquants/i);
  assert.match(markdown, /\| 2026-11 \|/);
  assert.doesNotMatch(markdown, /hidden-.*-id|2000-01-01|2027-01|^##+ (Question|Simulation)/m);
});

test('signale un échec de lecture des cours sans prétendre que CGI n’a aucun historique', () => {
  const markdown = portfolioContext(data, market, null, now);
  assert.match(markdown, /Historiques de clôture indisponibles/);
  assert.match(markdown, /Taux annuel de la poche Actions dans la Vue d’ensemble : 10 %/);
  assert.doesNotMatch(markdown, /hypothèse CGI|indice théorique/);
  assert.match(markdown, /^## Portefeuille SCPI$/m);
});
