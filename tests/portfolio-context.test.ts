import assert from 'node:assert/strict';
import test from 'node:test';
import { euro, type Portfolio, type Position } from '../src/lib/portfolio';
import { portfolioContext } from '../src/lib/portfolio-context';
import { portfolioSaveValues } from '../src/lib/portfolio-save';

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
  assert.ok(markdown.includes('Rendement estimé de la catégorie Actions dans la Vue d’ensemble : 10 %'));
  assert.ok(markdown.includes('simulation théorique à 10 % par an'));
  assert.match(markdown, /\| 1 an \| 10 % \| 100 % \|/);
  assert.match(markdown, /SCPI \\[|] Nord ## Sud/);
  assert.match(markdown, /revenus mensuels estimés : .*taux manquants/i);
  assert.match(markdown, /\| 2026-11 \|/);
  assert.doesNotMatch(markdown, /hidden-.*-id|2000-01-01|2027-01|^##+ (Question|Simulation)/m);
});

test('signale un échec de lecture des cours sans prétendre que CGI n’a aucun historique', () => {
  const markdown = portfolioContext(data, market, null, now);
  assert.match(markdown, /Historiques de clôture indisponibles/);
  assert.match(markdown, /Rendement estimé de la catégorie Actions dans la Vue d’ensemble : 10 %/);
  assert.doesNotMatch(markdown, /hypothèse CGI|indice théorique|simulation théorique/);
  assert.match(markdown, /^## Portefeuille SCPI$/m);
});

test('réutilise les mêmes libellés de placements et isole les sous-totaux des groupes', () => {
  const held: Position[] = [
    { ...positions[0], id: 'wpea', name: 'Mon WPEA', envelope: 'PEA', code: 'IE0002XZSHO1', amount: 600 },
    { ...positions[0], id: 'dcam', name: 'Mon DCAM', envelope: 'PEA', code: 'FR001400U5Q4', amount: 200 },
    positions[1],
  ];
  const markdown = portfolioContext({ ...data, readings: [{ ...data.readings[0], positions: held }] }, market, {}, now);
  const [overview, rest] = markdown.split('## Portefeuille boursier');
  const [stocks, scpi] = rest.split('## Portefeuille SCPI');
  const [periods, subtotal] = stocks.split('### Sous-totaux par groupe de placements');
  const header = '| Placement | Catégorie | Enveloppe | Code / ISIN |';
  assert.ok([overview, periods, scpi].every(section => section.includes(header)));
  for (const placement of ['| Mon WPEA | Actions | PEA | IE0002XZSHO1 |', '| Mon DCAM | Actions | PEA | FR001400U5Q4 |']) {
    assert.ok(overview.includes(placement));
    assert.equal(periods.split(placement).length - 1, 4);
  }
  const scpiPlacement = '| SCPI \\| Nord ## Sud | SCPI | Direct | — |';
  assert.ok(overview.includes(scpiPlacement) && scpi.includes(scpiPlacement));
  assert.doesNotMatch(periods, /^\| ETF Monde \|/m);
  assert.match(subtotal, /^\| ETF Monde \| Mon WPEA · Mon DCAM \| 1 an \|/m);
});

test('exporte les hypothèses fiscales par poche selon les montants détenus à la date du relevé', () => {
  const held: Position[] = [
    ...positions,
    { ...positions[0], id: 'cto', name: 'ETF CTO', envelope: 'CTO', amount: 200 },
    { id: 'livret', name: 'Livret A', envelope: 'Direct', category: 'Livret A', code: '', amount: 50, rate: 1.7 },
  ];
  const markdown = portfolioContext({
    ...data,
    allocationTarget: { Actions: 40, SCPI: 30, 'Livret A': 10, Or: 20 },
    personalContext: { marginalTaxRate: 11 },
    readings: [{ ...data.readings[0], total: 1250, positions: held }],
  }, market, null, now);
  assert.match(markdown, /\| Fiscalité indicative \(Simulation\) \|/);
  assert.match(markdown, /^\| Actions \|.*\| 21,16 % \|$/m); // 80 % PEE, 20 % CTO.
  assert.match(markdown, /^\| SCPI \|.*\| 25 % \|$/m);
  assert.match(markdown, /^\| Livret A \|.*\| 0 % \|$/m);
  assert.match(markdown, /^\| Or \|.*\| — \|$/m); // Cible seule, sans capital détenu.
  assert.match(markdown, /taux effectif global France \+ Europe/);
  assert.match(markdown, /Tranche marginale d’imposition \(TMI\) : 11 %/);
});

test('exporte le contexte renseigné et calcule l’âge à la date de Paris, sans exporter la naissance', () => {
  const birthDate = '2000-12-04';
  const notes = 'Famille de quatre avec deux enfants.\n\nJe travaille à 80 %.';
  const personalContext = { annualGrossSalary: 42000, marginalTaxRate: 30, primaryHomeMortgage: true, notes };
  const saved = portfolioSaveValues({ ...data, birthDate, personalContext }, data);
  assert.deepEqual(saved.data.personalContext, personalContext);
  assert.equal(saved.data.birthDate, birthDate);
  assert.equal(Object.hasOwn(saved, 'updated_at'), false);

  const before = portfolioContext(saved.data, market, {}, new Date('2026-12-03T22:59:59Z'));
  const onBirthday = portfolioContext(saved.data, market, {}, new Date('2026-12-03T23:00:00Z'));
  assert.match(before, /- Âge : 25 ans\./);
  assert.match(onBirthday, /- Âge : 26 ans\./);
  assert.ok(onBirthday.includes(`- Salaire annuel brut : ${euro(42000)}.`));
  assert.match(onBirthday, /- Tranche marginale d’imposition \(TMI\) : 30 %\./);
  assert.match(onBirthday, /- Crédit immobilier sur la résidence principale : En cours\./);
  assert.ok(onBirthday.includes(`### Notes de contexte\n\n${notes}\n\n`));
  assert.ok(!onBirthday.includes(birthDate));
});

test('distingue une valeur nulle ou négative au sens du statut d’un champ non renseigné', () => {
  const withoutBirthDate = { ...data, birthDate: undefined };
  const empty = portfolioContext(withoutBirthDate, market, {}, now);
  assert.doesNotMatch(empty, /## Contexte personnel/);

  const personalContext = { annualGrossSalary: 0, marginalTaxRate: 0, primaryHomeMortgageRemainingYears: 0, notes: ' \n ' };
  const markdown = portfolioContext({ ...withoutBirthDate, personalContext }, market, {}, now);
  assert.ok(markdown.includes(`- Salaire annuel brut : ${euro(0)}.`));
  assert.match(markdown, /- Tranche marginale d’imposition \(TMI\) : 0 %\./);
  assert.match(markdown, /- Crédit immobilier sur la résidence principale : Aucun crédit en cours\./);
  assert.doesNotMatch(markdown, /- Âge :|### Notes de contexte/);
});

test('enregistre et exporte la durée du crédit immobilier en années entières', () => {
  for (const [years, label] of [[15, '15 ans restants'], [1, '1 an restant']] as const) {
    const personalContext = { primaryHomeMortgageRemainingYears: years };
    const saved = portfolioSaveValues({ ...data, personalContext }, data);
    assert.deepEqual(saved.data.personalContext, personalContext);
    assert.ok(portfolioContext(saved.data, market, {}, now)
      .includes(`- Crédit immobilier sur la résidence principale : En cours, ${label}.`));
  }
  for (const years of [-1, 1.5]) {
    assert.throws(() => portfolioSaveValues({ ...data, personalContext: { primaryHomeMortgageRemainingYears: years } }, data),
      /nombre entier d’années/);
  }
  const legacy = { ...data, personalContext: { primaryHomeMortgage: false } };
  assert.match(portfolioContext(legacy, market, {}, now), /Crédit immobilier sur la résidence principale : Aucun crédit en cours\./);
});
