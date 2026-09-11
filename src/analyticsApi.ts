export type AnalyticsState = 'healthy' | 'degraded' | 'unknown' | 'not_configured' | 'blocked';
export type FreshnessState = 'fresh' | 'stale' | 'unknown';

export type AnalyticsRecommendation = {
  id: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  evidence: string;
  threshold: string;
  sample_count: number;
  confidence: number;
  window: { days: number; from: string; to: string; timezone: 'UTC' };
  next_step: string;
};

export type AnalyticsSummary = {
  schema_version: 1;
  status: AnalyticsState;
  generated_at: string;
  window: { days: number; from: string; to: string; timezone: 'UTC' };
  freshness: { state: FreshnessState; last_event_at: string | null; age_seconds: number | null };
  kpis: {
    events: number;
    page_loaded: number;
    cta_started: number;
    contact_mailto_clicked: number;
  };
  funnel: Array<{ event_type: string; label: string; count: number }>;
  timeseries: Array<{ day: string; page_loaded: number; cta_started: number; contact_mailto_clicked: number }>;
  errors: Array<{ error_class: string; count: number }>;
  breakdown: { device: Array<{ label: string; count: number }>; status: Array<{ label: string; count: number }> };
  latency: { sample_count: number; p50_ms: number | null; p95_ms: number | null };
  recommendations: AnalyticsRecommendation[];
};

export class AnalyticsApiError extends Error {
  constructor(public readonly code: 'unauthorized' | 'not_configured' | 'unavailable' | 'malformed') {
    super(code);
    this.name = 'AnalyticsApiError';
  }
}

const ANALYTICS_API_BASE = '../api/analytics';

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isBreakdown(value: unknown): value is Array<{ label: string; count: number }> {
  return Array.isArray(value) && value.every((item) => isObject(item) && typeof item.label === 'string' && isNumber(item.count));
}

function isSummary(value: unknown): value is AnalyticsSummary {
  if (!isObject(value) || value.schema_version !== 1 || typeof value.generated_at !== 'string') return false;
  if (!['healthy', 'degraded', 'unknown', 'not_configured', 'blocked'].includes(String(value.status))) return false;
  const kpiNames = ['events', 'page_loaded', 'cta_started', 'contact_mailto_clicked'] as const;
  if (!isObject(value.kpis) || !kpiNames.every((name) => isNumber(value.kpis[name]))) return false;
  if (!isObject(value.window) || !isNumber(value.window.days) || value.window.days < 1 || typeof value.window.from !== 'string' || typeof value.window.to !== 'string' || value.window.timezone !== 'UTC') return false;
  if (!isObject(value.freshness) || !['fresh', 'stale', 'unknown'].includes(String(value.freshness.state))) return false;
  if (!isObject(value.latency) || !isNumber(value.latency.sample_count) || (value.latency.p50_ms !== null && !isNumber(value.latency.p50_ms)) || (value.latency.p95_ms !== null && !isNumber(value.latency.p95_ms))) return false;
  if (!isObject(value.breakdown) || !isBreakdown(value.breakdown.device) || !isBreakdown(value.breakdown.status)) return false;
  if (!Array.isArray(value.timeseries) || !Array.isArray(value.funnel) || !Array.isArray(value.recommendations)) return false;
  return true;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json() as unknown;
  } catch {
    throw new AnalyticsApiError('malformed');
  }
}

function errorCode(response: Response, body: unknown): AnalyticsApiError['code'] {
  if (response.status === 401) return 'unauthorized';
  if (isObject(body) && body.status === 'not_configured') return 'not_configured';
  return 'unavailable';
}

export async function requestAnalyticsLink(): Promise<void> {
  const response = await fetch(`${ANALYTICS_API_BASE}/auth/request`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', credentials: 'same-origin' });
  if (!response.ok) throw new AnalyticsApiError(errorCode(response, await readJson(response)));
}

export async function verifyAnalyticsToken(token: string): Promise<void> {
  const response = await fetch(`${ANALYTICS_API_BASE}/auth/verify`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }), credentials: 'same-origin' });
  if (!response.ok) throw new AnalyticsApiError(errorCode(response, await readJson(response)));
  const body = await readJson(response);
  if (!isObject(body) || body.status !== 'authenticated') throw new AnalyticsApiError('malformed');
}

export async function loadAnalyticsSummary(days: number): Promise<AnalyticsSummary> {
  const boundedDays = Math.max(1, Math.min(30, Math.round(days)));
  const response = await fetch(`${ANALYTICS_API_BASE}/summary?days=${boundedDays}`, { credentials: 'same-origin', cache: 'no-store' });
  const body = await readJson(response);
  if (!response.ok) throw new AnalyticsApiError(errorCode(response, body));
  if (!isSummary(body)) throw new AnalyticsApiError('malformed');
  return body;
}

export async function logoutAnalytics(): Promise<void> {
  const response = await fetch(`${ANALYTICS_API_BASE}/auth/logout`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', credentials: 'same-origin' });
  if (!response.ok) throw new AnalyticsApiError(errorCode(response, await readJson(response)));
}
