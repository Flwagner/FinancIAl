// Deploy the exact artifact produced by the build, without listing artifacts.
// API: https://docs.github.com/en/rest/pages/pages#create-a-github-pages-deployment
module.exports = async function deployPages({ github, context, core, artifactId }, {
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)),
  now = Date.now,
  timeoutMs = 600000,
} = {}) {
  const numericArtifactId = Number(artifactId);
  if (!/^[1-9]\d*$/.test(String(artifactId)) || !Number.isSafeInteger(numericArtifactId)) {
    throw new Error('Identifiant d’archive Pages manquant ou invalide.');
  }
  const repo = { owner: context.repo.owner, repo: context.repo.repo };
  const oidcToken = await core.getIDToken();
  const { data: deployment } = await github.request('POST /repos/{owner}/{repo}/pages/deployments', {
    ...repo,
    artifact_id: numericArtifactId,
    pages_build_version: context.sha,
    oidc_token: oidcToken,
  });
  const deploymentId = deployment.id || deployment.status_url?.split('/').pop();
  if (!deploymentId) throw new Error('GitHub n’a pas renvoyé d’identifiant de déploiement Pages.');
  core.info(`Déploiement Pages ${deploymentId}, archive ${artifactId}.`);
  const params = { ...repo, deployment_id: deploymentId };
  const deadline = now() + timeoutMs;
  const terminalErrors = new Set([
    'deployment_failed', 'deployment_content_failed', 'deployment_cancelled', 'deployment_lost',
  ]);
  let terminal = false, errors = 0;
  try {
    while (now() < deadline) {
      let status;
      try {
        const response = await github.request('GET /repos/{owner}/{repo}/pages/deployments/{deployment_id}', params);
        status = response.data.status;
        errors = 0;
      } catch (error) {
        // Only retry reads, never creation: retrying POST could create two deployments.
        if (!(error.status === 404 || error.status === 429 || error.status >= 500) || ++errors >= 5) throw error;
        core.warning(`Statut Pages temporairement indisponible (HTTP ${error.status}).`);
      }
      if (status === 'succeed') {
        terminal = true;
        core.setOutput('page_url', deployment.page_url || deployment.html_url);
        core.info('Publication Pages réussie.');
        return;
      }
      if (terminalErrors.has(status)) {
        terminal = true;
        throw new Error(`Échec du déploiement Pages : ${status}.`);
      }
      if (status) core.info(`Statut Pages : ${status}.`);
      await sleep(Math.min(5000, Math.max(0, deadline - now())));
    }
    throw new Error('Délai de publication Pages dépassé (10 minutes maximum).');
  } catch (error) {
    if (!terminal) {
      try {
        await github.request('POST /repos/{owner}/{repo}/pages/deployments/{deployment_id}/cancel', params);
      } catch {
        core.warning('Impossible d’annuler le déploiement Pages en attente.');
      }
    }
    throw error;
  }
};
