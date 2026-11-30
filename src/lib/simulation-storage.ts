import { parseScenarios, type Scenario } from './projection';

export type SimulationSettings = {
  inflation: number;          // %/an, 0 à 20
  inflationEnabled: boolean;
  taxEnabled: boolean;
  retirement?: { rate: number; years: number };
};
export const defaultSimulationSettings: SimulationSettings = { inflation: 2, inflationEnabled: false, taxEnabled: false };
export function parseSimulationSettings(value: unknown): SimulationSettings | null {
  if (value === undefined) return defaultSimulationSettings;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { inflation, inflationEnabled, taxEnabled, retirement } = value as Record<string, unknown>;
  if (typeof inflation !== 'number' || !Number.isFinite(inflation) || inflation < 0 || inflation > 20) return null;
  if (typeof inflationEnabled !== 'boolean' || typeof taxEnabled !== 'boolean') return null;
  if (retirement !== undefined) {
    if (!retirement || typeof retirement !== 'object' || Array.isArray(retirement)) return null;
    const { rate, years } = retirement as Record<string, unknown>;
    if (typeof rate !== 'number' || !Number.isFinite(rate) || rate < 0 || rate > 100
      || typeof years !== 'number' || !Number.isInteger(years) || years < 1 || years > 50) return null;
    return { inflation, inflationEnabled, taxEnabled, retirement: { rate, years } };
  }
  return { inflation, inflationEnabled, taxEnabled };
}
export type SimulationWorkspace = { scenarios: Scenario[]; horizon: number; settings: SimulationSettings };
export type SimulationDraft = SimulationWorkspace & { base: string | null };
// JSONB réordonne les clés : la comparaison ne doit pas créer de faux conflits.
export function simulationFingerprint(scenarios: Scenario[] | null | undefined, horizon = 20,
  settings: SimulationSettings = defaultSimulationSettings): string | null {
  if (!scenarios) return null;
  return JSON.stringify({ scenarios, horizon, settings }, (_key, value) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) : value);
}
export function parseSimulationDraft(raw: string | null): SimulationDraft | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    if (!value || (value.base !== null && typeof value.base !== 'string')) return null;
    const horizon = value.horizon === undefined ? 20 : value.horizon;
    if (!Number.isInteger(horizon) || horizon < 1 || horizon > 30) return null;
    const settings = parseSimulationSettings(value.settings);
    if (!settings) return null;
    const scenarios = parseScenarios(JSON.stringify(value.scenarios));
    return scenarios ? { scenarios, base: value.base, horizon, settings } : null;
  } catch { return null; }
}
export function resolveSimulationDraft(cloud: Scenario[] | null, draft: SimulationDraft | null, legacy: Scenario[] | null,
  cloudHorizon = 20, cloudSettings: SimulationSettings = defaultSimulationSettings, dismissedRecovery: string | null = null) {
  const local: SimulationWorkspace | null = draft
    ? { scenarios: draft.scenarios, horizon: draft.horizon, settings: draft.settings }
    : legacy ? { scenarios: legacy, horizon: 20, settings: defaultSimulationSettings } : null;
  if (!cloud) return { workspace: local, recovery: null };
  const fingerprint = simulationFingerprint(cloud, cloudHorizon, cloudSettings);
  if (draft && draft.base === fingerprint) return { workspace: local, recovery: null };
  const pending = local && (!draft
    || simulationFingerprint(draft.scenarios, draft.horizon, draft.settings) !== draft.base);
  const localFingerprint = local && simulationFingerprint(local.scenarios, local.horizon, local.settings);
  // Une version d’un autre appareil prime sur un ancien brouillon, sans le jeter.
  return { workspace: { scenarios: cloud, horizon: cloudHorizon, settings: cloudSettings },
    recovery: pending && localFingerprint !== fingerprint && localFingerprint !== dismissedRecovery ? local : null };
}
