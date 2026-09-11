/* @vitest-environment jsdom */
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AnalyticsApp from './AnalyticsApp';

describe('analytics dashboard boundary', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    window.location.hash = '';
  });

  afterEach(() => {
    flushSync(() => root.unmount());
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  it('does not render authenticated data without a valid session', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'error', code: 'unauthorized' }), { status: 401 })));
    flushSync(() => root.render(<AnalyticsApp />));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(container.textContent).toContain('Soukromý dashboard');
    expect(container.textContent).not.toContain('Provoz pod kontrolou');
  });

  it('renders KPI, chart fallback and recommendation evidence from aggregate DTO', async () => {
    const summary = { schema_version: 1, status: 'healthy', generated_at: '2026-09-03T10:00:00+00:00', window: { days: 7, from: '2026-08-27T10:00:00+00:00', to: '2026-09-03T10:00:00+00:00', timezone: 'UTC' }, freshness: { state: 'fresh', last_event_at: '2026-09-03T09:55:00+00:00', age_seconds: 300 }, kpis: { events: 20, page_loaded: 10, cta_started: 6, contact_mailto_clicked: 5 }, funnel: [{ event_type: 'page_loaded', label: 'Načtení stránky', count: 10 }, { event_type: 'contact_mailto_clicked', label: 'E-mail CTA', count: 5 }], timeseries: [{ day: '2026-09-03', page_loaded: 10, cta_started: 6, contact_mailto_clicked: 5 }], errors: [{ error_class: 'smtp', count: 1 }], breakdown: { device: [{ label: 'desktop', count: 12 }], status: [{ label: 'success', count: 15 }] }, latency: { sample_count: 5, p50_ms: 80, p95_ms: 240 }, recommendations: [{ id: 'no-threshold-breach', severity: 'info', title: 'Bez překročení sledovaných prahů', evidence: 'Dostupná data nepřekračují minimální prahy deterministického MVP.', threshold: 'p95 ≥ 2000 ms', sample_count: 20, confidence: 0.9, window: { days: 7, from: '2026-08-27T10:00:00+00:00', to: '2026-09-03T10:00:00+00:00', timezone: 'UTC' }, next_step: 'Pokračovat ve sledování trendu.' }] };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(summary), { status: 200 })));
    flushSync(() => root.render(<AnalyticsApp />));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(container.textContent).toContain('Provoz pod kontrolou');
    expect(container.textContent).toContain('20');
    expect(container.textContent).toContain('Bez překročení sledovaných prahů');
    expect(container.textContent).toContain('Kontext provozu');
    expect(container.querySelector('table')).not.toBeNull();
  });
});
