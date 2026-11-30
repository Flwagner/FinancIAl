'use client';
import { useEffect, useMemo, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { euro, percent1 } from '@/lib/portfolio';
import type { ProjectionPoint, SimulationLine } from '@/lib/projection';
import { projectionAxis, projectionAxisLabel } from '@/lib/projection-axis';
import { projectRetirement, retirementChartPoints, stableRetirementRate } from '@/lib/retirement';

function RetirementNumber({ label, value, min, max, step, onChange }: {
  label: string; value: number; min: number; max: number; step: number; onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const parsed = draft.trim() ? Number(draft) : NaN;
  const valid = Number.isFinite(parsed) && parsed >= min && parsed <= max && (step !== 1 || Number.isInteger(parsed));
  return <input aria-label={label} aria-invalid={!valid} type="number" min={min} max={max} step={step} value={draft}
    onBlur={() => setDraft(String(value))}
    onChange={e => {
      setDraft(e.target.value);
      const next = e.target.valueAsNumber;
      if (Number.isFinite(next) && next >= min && next <= max && (step !== 1 || Number.isInteger(next))) {
        const rounded = step === 1 ? next : Number(next.toFixed(1));
        setDraft(String(rounded));
        onChange(rounded);
      }
    }} />;
}

export default function RetirementSimulation({ start, lines, rate: selectedRate, years, accumulationYears, inflation, taxEnabled, scenarioName, startAge, onChange }: {
  start: ProjectionPoint; lines: SimulationLine[]; rate?: number; years: number; accumulationYears: number;
  inflation: number; taxEnabled: boolean; scenarioName: string; startAge: number | null;
  onChange: (settings: { rate: number; years: number }) => void;
}) {
  const stable = useMemo(() => stableRetirementRate(start, lines, years, { inflation, accumulationYears }),
    [start, lines, years, inflation, accumulationYears]);
  const rate = Number((selectedRate ?? stable?.rate ?? 0).toFixed(1));
  const points = useMemo(() => projectRetirement(start, lines, rate, years, { inflation, accumulationYears }),
    [start, lines, rate, years, inflation, accumulationYears]);
  const initial = points[0], first = points[1], end = points.at(-1)!;
  const variation = initial.capital ? (end.capital / initial.capital - 1) * 100 : 0;
  const minimum = Math.min(...points.map(p => p.capital));
  let peak = initial.capital, drawdown = 0;
  for (const point of points) {
    peak = Math.max(peak, point.capital);
    if (peak) drawdown = Math.max(drawdown, (1 - point.capital / peak) * 100);
  }
  const axis = projectionAxis([...points.map(p => p.capital), minimum * .95], true);
  const chart = retirementChartPoints(points);
  const incomeAxis = projectionAxis([...chart.map(p => p.monthlyIncome), Math.min(...chart.map(p => p.monthlyIncome)) * .95], true);
  const unit = inflation ? 'euros d’aujourd’hui' : 'euros courants';
  return <>
    <div className="sim-result-heading"><h2 id="sim-retirement-title">Calcul de rente</h2><span className="tag">PHASE DE RENTE</span></div>
    <section className="panel sim-retirement" aria-labelledby="sim-retirement-title">
    <div className="panel-heading"><div><p>{scenarioName} · départ dans {accumulationYears} ans{startAge !== null ? ` · à ${startAge} ans` : ''}</p></div></div>
    <p className="sim-help">À partir de <b>{euro(initial.capital)}</b> accumulés, sans nouvel apport d’épargne. Retrait recalculé sur le patrimoine au début de chaque année, réparti sur 12 mois. Montants en {unit}.</p>
    <div className="sim-fields sim-retirement-fields">
      <label>Retrait annuel (%)<RetirementNumber label="Taux de retrait annuel" min={0} max={100} step={0.1} value={rate}
        onChange={value => onChange({ rate: value, years })} /></label>
      <label>Durée de rente (ans)<RetirementNumber label="Durée de rente" min={1} max={50} step={1} value={years}
        onChange={value => onChange({ rate, years: value })} /></label>
      <button type="button" className="sim-stabilize-button" disabled={!stable}
        aria-describedby="sim-stabilize-help"
        onClick={() => stable && onChange({ rate: stable.rate, years })}>Stabiliser le capital</button>
    </div>
    <p id="sim-stabilize-help" className="sim-help sim-stabilize-help" role="status">
      {!stable ? 'Aucun capital disponible pour calculer un taux de retrait.' : rate === stable.rate
        ? <>Taux ajusté : {stable.rate.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %. Écart maximal au capital de départ : {percent1(stable.deviation)} aux échéances annuelles, en {unit}. {stable.deviation > 0.01 ? 'Une stabilité parfaite n’est pas atteinte avec ce taux arrondi dans ce scénario.' : 'Capital stable aux échéances annuelles dans cette projection.'}</>
        : <>Cherche le taux constant qui minimise le plus grand écart au capital de départ sur les {years} ans, en {unit}, avec la fiscalité choisie. La stabilité parfaite n’est pas toujours possible.</>}
    </p>
    <div className="metrics sim-retirement-metrics">
      <section className="metric featured"><div className="metric-label">Rente mensuelle · première année</div><strong className="lime">{euro(first.monthlyIncome)}</strong><div className="metric-note">{taxEnabled ? 'Après impôts estimés sur les revenus et les cessions' : 'Sans fiscalité'} · moyenne mensuelle</div></section>
      <section className="metric"><div className="metric-label">Rente mensuelle · année {years}</div><strong className="lime">{euro(end.monthlyIncome)}</strong><div className="metric-note">Variable : elle suit l’évolution du capital</div></section>
      <section className="metric"><div className="metric-label">Capital après {years} ans de rente</div><strong>{euro(end.capital)}</strong><div className="metric-note">{variation >= 0 ? '+' : ''}{percent1(variation)} par rapport au début de la rente</div></section>
    </div>
    <p className="sim-retirement-status" role="status">{initial.capital === 0 ? 'Aucun capital disponible au départ.' : variation >= -0.01 ? 'Capital de départ préservé à l’échéance dans cette projection.' : 'Capital de départ entamé à l’échéance dans cette projection.'} Minimum projeté : <b>{euro(minimum)}</b>. Baisse maximale depuis un sommet, mesurée aux échéances annuelles : <b>{percent1(drawdown)}</b>.</p>
    <p className="sim-help sim-retirement-axis-labels"><span>Capital (€)</span><span className="lime">Rente (€/mois)</span></p>
    <div className="sim-chart-canvas" role="img" aria-label={`Évolution du capital pendant ${years} ans de rente : de ${euro(initial.capital)} à ${euro(end.capital)}. Rente mensuelle : de ${euro(first.monthlyIncome)} à ${euro(end.monthlyIncome)}.`}>
      <ResponsiveContainer width="100%" height="100%"><LineChart data={chart} margin={{ top: 20, right: 5, left: 0, bottom: 5 }}>
        <CartesianGrid stroke="#2b322c" strokeDasharray="3 5" vertical={false} />
        <XAxis dataKey="year" tickFormatter={v => Number(v) === 0 ? 'Départ' : `+${v} ${Number(v) === 1 ? 'an' : 'ans'}`} interval="preserveStartEnd" minTickGap={25} stroke="#8b968d" fontSize={11} />
        <YAxis yAxisId="capital" width={75} domain={axis.domain} ticks={axis.ticks} interval={0} tickFormatter={projectionAxisLabel} stroke="var(--text)" fontSize={11} />
        <YAxis yAxisId="income" orientation="right" width={65} domain={incomeAxis.domain} ticks={incomeAxis.ticks} interval={0} tickFormatter={projectionAxisLabel} stroke="#b4ee70" fontSize={11} />
        <ReferenceLine yAxisId="capital" y={initial.capital} stroke="#8b968d" strokeDasharray="5 5" />
        <Tooltip content={({ active, payload }) => {
          const point = payload?.[0]?.payload as typeof first | undefined;
          return active && point ? <div className="sim-retirement-tooltip"><b>{point.year ? `Année ${point.year} de rente` : 'Début de la rente'}{startAge !== null ? ` · ${startAge + point.year} ans` : ''}</b><p>Capital : {euro(point.capital)}</p><p className="lime">Rente mensuelle moyenne : {euro(point.monthlyIncome)}</p><small>{unit}</small></div> : null;
        }} />
        <Legend />
        <Line yAxisId="capital" type="monotone" dataKey="capital" name="Capital restant (€)" stroke="var(--text)" strokeWidth={3} dot={false} isAnimationActive={false} />
        <Line yAxisId="income" type="monotone" dataKey="monthlyIncome" name="Rente mensuelle (€/mois)" stroke="#b4ee70" strokeWidth={3} dot={false} isAnimationActive={false} />
      </LineChart></ResponsiveContainer>
    </div>
    <p className="sim-help">Les deux axes ont des échelles distinctes : compare leurs évolutions, pas leur hauteur. Au départ, la rente affichée est celle estimée pour la première année ; ensuite, chaque point indique la moyenne mensuelle de l’année écoulée. Pointillés : capital de départ.</p>
    <details className="sim-retirement-assumptions"><summary>Hypothèses de calcul{taxEnabled ? ' et fiscalité' : ''}</summary>
    <p className="sim-help">Pointillés : capital au début de la rente. Les dividendes et loyers nets financent d’abord le retrait ; le complément est vendu proportionnellement dans les poches. L’excédent de revenus est réinvesti sur sa poche. Les réglages d’épargne et de réinvestissement de la phase d’accumulation ne s’appliquent plus ici.</p>
    {taxEnabled && <p className="sim-help">Le taux saisi fixe le budget avant impôt sur les cessions, après impôt sur les revenus distribués. La rente affichée déduit aussi les impôts estimés sur les plus-values des ventes. Le prix de revient de l’accumulation est conservé : aucune liquidation ni remise à zéro fiscale au départ. Les plus-values antérieures au début de la simulation restent exclues. Le capital restant n’est pas diminué d’un impôt de liquidation hypothétique, quel que soit l’affichage choisi au-dessus.</p>}
    </details>
    <p className="stock-disclaimer">Retirer un pourcentage du capital restant réduit la rente si le patrimoine baisse : cela ne garantit ni le maintien du capital, ni un revenu suffisant. Projection à rendements constants selon les taux des poches, sans simulation de krach ni de risque de séquence, sans frais ni contraintes de liquidité (notamment SCPI). Les baisses réelles peuvent être beaucoup plus fortes.</p>
  </section></>;
}
