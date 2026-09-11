import { useEffect, useMemo, useState } from 'react';
import { AnalyticsApiError, AnalyticsRecommendation, AnalyticsSummary, loadAnalyticsSummary, logoutAnalytics, requestAnalyticsLink, verifyAnalyticsToken } from './analyticsApi';
import './analytics.css';

type ViewState = 'checking' | 'login' | 'dashboard' | 'error';

function formatNumber(value: number): string {
  return new Intl.NumberFormat('cs-CZ').format(value);
}

function formatPercent(value: number): string {
  return `${Math.round(value * 100)} %`;
}

function statusLabel(status: AnalyticsSummary['status']): string {
  return { healthy: 'HEALTHY', degraded: 'DEGRADED', unknown: 'UNKNOWN', not_configured: 'NOT CONFIGURED', blocked: 'BLOCKED' }[status];
}

function errorMessage(error: unknown): string {
  if (error instanceof AnalyticsApiError) {
    if (error.code === 'not_configured') return 'Analytika není na tomto prostředí aktivovaná.';
    if (error.code === 'unauthorized') return 'Přístup vypršel. Vyžádejte si nový jednorázový odkaz.';
    if (error.code === 'malformed') return 'Server vrátil nečitelná analytická data.';
  }
  return 'Analytická služba je dočasně nedostupná.';
}

function LineChart({ series }: { series: AnalyticsSummary['timeseries'] }) {
  const width = 720;
  const height = 220;
  const maxValue = Math.max(1, ...series.flatMap((item) => [item.page_loaded, item.cta_started, item.contact_mailto_clicked]));
  const points = (key: 'page_loaded' | 'cta_started' | 'contact_mailto_clicked') => series.map((item, index) => `${(index / Math.max(series.length - 1, 1)) * width},${height - (item[key] / maxValue) * (height - 24) - 12}`).join(' ');
  return <div className="chart-wrap"><svg className="chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby="trend-title trend-desc"><title id="trend-title">Vývoj událostí v čase</title><desc id="trend-desc">Čárový graf načtení stránky, začatých kontaktů a aktivace e-mailového handoffu.</desc><line x1="0" y1={height - 12} x2={width} y2={height - 12} className="chart-axis" /><polyline points={points('page_loaded')} className="line line-blue" /><polyline points={points('cta_started')} className="line line-teal" /><polyline points={points('contact_mailto_clicked')} className="line line-coral" /></svg><div className="legend"><span className="legend-blue">Načtení</span><span className="legend-teal">Kontakt</span><span className="legend-coral">E-mail CTA</span></div><table className="sr-only"><caption>Tabulková data vývoje událostí</caption><thead><tr><th>Den</th><th>Načtení</th><th>Kontakt</th><th>E-mail CTA</th></tr></thead><tbody>{series.map((item) => <tr key={item.day}><th>{item.day}</th><td>{item.page_loaded}</td><td>{item.cta_started}</td><td>{item.contact_mailto_clicked}</td></tr>)}</tbody></table></div>;
}

function FunnelChart({ summary }: { summary: AnalyticsSummary }) {
  const max = Math.max(1, ...summary.funnel.map((item) => item.count));
  return <div className="funnel" aria-label="Funnel událostí">{summary.funnel.map((item) => <div className="funnel-row" key={item.event_type}><div className="funnel-label"><span>{item.label}</span><strong>{formatNumber(item.count)}</strong></div><div className="funnel-track"><span style={{ width: `${(item.count / max) * 100}%` }} /></div></div>)}</div>;
}

function Recommendation({ item }: { item: AnalyticsRecommendation }) {
  return <article className={`recommendation recommendation-${item.severity}`}><div className="recommendation-head"><span>{item.severity.toUpperCase()}</span><h3>{item.title}</h3></div><p>{item.evidence}</p><dl><div><dt>Práh</dt><dd>{item.threshold}</dd></div><div><dt>Vzorek</dt><dd>{formatNumber(item.sample_count)}</dd></div><div><dt>Jistota heuristiky</dt><dd>{formatPercent(item.confidence)}</dd></div></dl><p className="next-step"><strong>Další krok:</strong> {item.next_step}</p></article>;
}

function BreakdownList({ title, items }: { title: string; items: Array<{ label: string; count: number }> }) {
  const max = Math.max(1, ...items.map((item) => item.count));
  return <div className="breakdown-list"><h3>{title}</h3>{items.length === 0 ? <p className="panel-note">Bez dat v okně.</p> : <ul>{items.map((item) => <li key={item.label}><div className="breakdown-label"><span>{item.label}</span><strong>{formatNumber(item.count)}</strong></div><div className="breakdown-track"><span style={{ width: `${(item.count / max) * 100}%` }} /></div></li>)}</ul>}</div>;
}

function Breakdown({ summary }: { summary: AnalyticsSummary }) {
  return <section className="analytics-panel analytics-panel-wide"><div className="panel-heading"><div><p className="eyebrow">SEGMENTACE</p><h2>Kontext provozu</h2></div><span className="panel-note">hrubé anonymní třídy</span></div><div className="breakdown-grid"><BreakdownList title="Zařízení" items={summary.breakdown.device} /><BreakdownList title="Stav requestu" items={summary.breakdown.status} /></div></section>;
}

function Dashboard({ summary, onDaysChange, days, onLogout }: { summary: AnalyticsSummary; onDaysChange: (days: number) => void; days: number; onLogout: () => void }) {
  const lastEvent = summary.freshness.last_event_at ? new Date(summary.freshness.last_event_at).toLocaleString('cs-CZ', { timeZone: 'UTC' }) + ' UTC' : 'bez události';
  const kpis = useMemo(() => [
    ['Události', formatNumber(summary.kpis.events)], ['Načtení', formatNumber(summary.kpis.page_loaded)], ['Kliknutí na e-mail CTA', formatNumber(summary.kpis.contact_mailto_clicked)], ['Začatý kontakt', formatNumber(summary.kpis.cta_started)], ['API p95', summary.latency.p95_ms === null ? '—' : `${formatNumber(summary.latency.p95_ms)} ms`],
  ], [summary]);
  return <main className="analytics-shell"><header className="analytics-header"><div><p className="eyebrow">JOLANDAI / ANALYTICS</p><h1>Provoz pod kontrolou.</h1><p className="analytics-intro">Anonymní agregované signály z landing page a serveru. Čísla jsou počty událostí, nikoli unikátní návštěvníci.</p></div><div className="analytics-actions"><label htmlFor="period">Okno</label><select id="period" value={days} onChange={(event) => onDaysChange(Number(event.target.value))}><option value="7">7 dní</option><option value="14">14 dní</option><option value="30">30 dní</option></select><button type="button" className="button-secondary" onClick={onLogout}>Odhlásit</button></div></header><section className={`health-banner health-${summary.status}`} aria-live="polite"><strong>{statusLabel(summary.status)}</strong><span>Poslední událost: {lastEvent}</span><span>UTC okno: {summary.window.days} dní</span></section><section className="kpi-grid" aria-label="Klíčové ukazatele">{kpis.map(([label, value]) => <article className="kpi-card" key={label}><span>{label}</span><strong>{value}</strong></article>)}</section><div className="analytics-grid"><section className="analytics-panel analytics-panel-wide"><div className="panel-heading"><div><p className="eyebrow">TREND</p><h2>Události v čase</h2></div><span className="panel-note">server UTC</span></div><LineChart series={summary.timeseries} /></section><section className="analytics-panel"><div className="panel-heading"><div><p className="eyebrow">KONTAKT</p><h2>Kontakt v čase</h2></div><span className="panel-note">počty událostí</span></div><FunnelChart summary={summary} /></section><section className="analytics-panel"><div className="panel-heading"><div><p className="eyebrow">RED / USE</p><h2>Chyby a latence</h2></div></div><div className="latency-grid"><div><span>p50</span><strong>{summary.latency.p50_ms === null ? '—' : `${summary.latency.p50_ms} ms`}</strong></div><div><span>p95</span><strong>{summary.latency.p95_ms === null ? '—' : `${summary.latency.p95_ms} ms`}</strong></div><div><span>Vzorek</span><strong>{formatNumber(summary.latency.sample_count)}</strong></div></div><ul className="error-list">{summary.errors.length === 0 ? <li>Žádná klasifikovaná chyba v okně.</li> : summary.errors.map((item) => <li key={item.error_class}><span>{item.error_class}</span><strong>{formatNumber(item.count)}</strong></li>)}</ul></section><Breakdown summary={summary} /><section className="analytics-panel analytics-panel-wide"><div className="panel-heading"><div><p className="eyebrow">DECISION SUPPORT</p><h2>Doporučení</h2></div><span className="panel-note">deterministické heuristiky</span></div><div className="recommendations">{summary.recommendations.map((item) => <Recommendation key={item.id} item={item} />)}</div></section></div><footer className="analytics-footer"><span>Schema v{summary.schema_version} · Aktualizováno {new Date(summary.generated_at).toLocaleString('cs-CZ', { timeZone: 'UTC' })} UTC</span><a href="../">Zpět na landing</a></footer></main>;
}

export default function AnalyticsApp() {
  const [view, setView] = useState<ViewState>('checking');
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [days, setDays] = useState(30);
  const [message, setMessage] = useState('');
  const [tokenMessage, setTokenMessage] = useState('');

  async function load(daysToLoad = days) {
    try {
      const next = await loadAnalyticsSummary(daysToLoad);
      setSummary(next);
      setView('dashboard');
      setMessage('');
    } catch (error) {
      if (error instanceof AnalyticsApiError && error.code === 'unauthorized') setView('login');
      else { setView('error'); setMessage(errorMessage(error)); }
    }
  }

  useEffect(() => {
    const token = new URLSearchParams(window.location.hash.replace(/^#/, '')).get('token');
    if (token) {
      window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
      void verifyAnalyticsToken(token).then(() => load()).catch((error: unknown) => { setView('login'); setTokenMessage(errorMessage(error)); });
    } else void load();
  }, []);

  if (view === 'checking') return <main className="analytics-shell centered"><p className="eyebrow">JOLANDAI / ANALYTICS</p><h1>Ověřuji přístup…</h1></main>;
  if (view === 'error') return <main className="analytics-shell centered"><p className="eyebrow">JOLANDAI / ANALYTICS</p><h1>Analytika není dostupná.</h1><p className="notice">{message}</p><button type="button" className="button-primary" onClick={() => void load()}>Zkusit znovu</button><a href="../">Zpět na landing</a></main>;
  if (view === 'login') return <main className="analytics-shell centered"><p className="eyebrow">JOLANDAI / ANALYTICS</p><h1>Soukromý dashboard.</h1><p className="analytics-intro">Přístup je chráněný jednorázovým odkazem platným 24 hodin. Odkaz se po prvním použití zneplatní.</p>{tokenMessage && <p className="notice" role="alert">{tokenMessage}</p>}<button type="button" className="button-primary" onClick={() => void requestAnalyticsLink().then(() => setMessage('Pokud je analytika nakonfigurovaná, odkaz byl odeslán na schválenou runtime schránku.')).catch((error: unknown) => setMessage(errorMessage(error)))}>Vyžádat přístupový odkaz</button>{message && <p className="notice" role="status">{message}</p>}<a href="../">Zpět na landing</a></main>;
  return summary ? <Dashboard summary={summary} days={days} onDaysChange={(nextDays) => { setDays(nextDays); void load(nextDays); }} onLogout={() => void logoutAnalytics().then(() => setView('login')).catch((error: unknown) => setMessage(errorMessage(error)))} /> : null;
}
