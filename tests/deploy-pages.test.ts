import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import deployPages from '../scripts/deploy-pages.cjs';

function harness(statuses: Array<string | number> = ['succeed']) {
  const calls: Array<{ route: string; params: Record<string, unknown> }> = [];
  const outputs: Record<string, unknown> = {};
  let time = 0;
  const args = {
    artifactId: '15393760186',
    context: { repo: { owner: 'owner', repo: 'repo' }, sha: 'commit' },
    core: {
      getIDToken: async () => 'test-oidc-token',
      info: () => {}, warning: () => {},
      setOutput: (name: string, value: unknown) => { outputs[name] = value; },
    },
    github: {
      request: async (route: string, params: Record<string, unknown>) => {
        calls.push({ route, params });
        if (route.endsWith('/cancel')) return { data: {} };
        if (route.startsWith('POST')) return { data: { id: 'deployment', page_url: 'https://example.github.io/repo/' } };
        const status = statuses.shift() ?? 'building';
        if (typeof status === 'number') throw Object.assign(new Error('API unavailable'), { status });
        return { data: { status } };
      },
    },
  };
  const options = { now: () => time, sleep: async (ms: number) => { time += ms; }, timeoutMs: 15000 };
  return { args, options, calls, outputs };
}

test('Pages : déploie l’identifiant exact de l’upload avec OIDC, sans recherche par nom', async () => {
  const h = harness(['building', 'succeed']);
  await deployPages(h.args, h.options);
  assert.deepEqual(h.calls[0].params, {
    owner: 'owner', repo: 'repo', artifact_id: 15393760186,
    pages_build_version: 'commit', oidc_token: 'test-oidc-token',
  });
  assert.equal(h.outputs.page_url, 'https://example.github.io/repo/');
  assert.equal(typeof h.calls[0].params.artifact_id, 'number', 'le schéma de l’API Pages exige un nombre');
  assert.equal(h.calls.filter(c => c.route.startsWith('POST')).length, 1);
  assert.ok(h.calls.every(c => !c.route.includes('/artifacts')));
});

test('Pages : aucun déploiement si l’upload n’a pas produit d’identifiant', async () => {
  for (const artifactId of ['', 'undefined', '0', '-1', 'name', '1.5', '9007199254740993']) {
    const h = harness();
    await assert.rejects(deployPages({ ...h.args, artifactId }, h.options), /invalide/);
    assert.equal(h.calls.length, 0);
  }
});

test('Pages : les lectures transitoirement indisponibles sont retentées sans recréer le déploiement', async () => {
  const h = harness([503, 404, 'succeed']);
  await deployPages(h.args, h.options);
  assert.equal(h.calls.filter(c => c.route.startsWith('POST')).length, 1);
});

test('Pages : les échecs définitifs ne sont pas masqués', async () => {
  for (const status of ['deployment_failed', 'deployment_content_failed', 'deployment_cancelled', 'deployment_lost']) {
    const h = harness([status]);
    await assert.rejects(deployPages(h.args, h.options), new RegExp(status));
    assert.equal(h.outputs.page_url, undefined);
    assert.equal(h.calls.length, 2);
  }
});

test('Pages : délai borné et annulation du déploiement en attente', async () => {
  const h = harness(['building']);
  await assert.rejects(deployPages(h.args, h.options), /Délai/);
  assert.ok(h.calls.at(-1)!.route.endsWith('/cancel'));
  assert.equal(h.outputs.page_url, undefined);
});

test('Pages : erreur d’autorisation immédiate, sans boucle ni nouvelle création', async () => {
  const h = harness([403]);
  await assert.rejects(deployPages(h.args, h.options), /API unavailable/);
  assert.equal(h.calls.filter(c => c.route.endsWith('/cancel')).length, 1);
  assert.equal(h.calls.filter(c => c.route.endsWith('/deployments') && c.route.startsWith('POST')).length, 1);
});

test('Pages : une création échouée n’est jamais répétée automatiquement', async () => {
  const h = harness();
  let count = 0;
  h.args.github.request = async () => {
    count++;
    throw Object.assign(new Error('creation failed'), { status: 503 });
  };
  await assert.rejects(deployPages(h.args, h.options), /creation failed/);
  assert.equal(count, 1);
});

test('Pages : les erreurs transitoires répétées finissent en échec avec annulation', async () => {
  const h = harness([503, 503, 503, 503, 503]);
  await assert.rejects(deployPages(h.args, { ...h.options, timeoutMs: 600000 }), /API unavailable/);
  assert.equal(h.calls.filter(c => c.route.startsWith('GET')).length, 5);
  assert.ok(h.calls.at(-1)!.route.endsWith('/cancel'));
});

test('workflow Pages : compilation séparée et identifiant transmis explicitement, publication non interrompue', () => {
  const workflow = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8');
  assert.match(workflow, /cancel-in-progress: false/);
  assert.match(workflow, /artifact_id: \$\{\{ steps\.upload\.outputs\.artifact_id \}\}/);
  assert.match(workflow, /deploy:\n\s+needs: build/);
  assert.match(workflow, /PAGES_ARTIFACT_ID: \$\{\{ needs\.build\.outputs\.artifact_id \}\}/);
  assert.match(workflow, /pages: write/);
  assert.match(workflow, /id-token: write/);
  assert.doesNotMatch(workflow, /uses: actions\/deploy-pages@/);
});
