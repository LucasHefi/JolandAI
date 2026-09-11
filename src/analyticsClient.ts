export type PublicAnalyticsEventType =
  | 'page_loaded'
  | 'cta_started'
  | 'contact_mailto_clicked';

export type PublicAnalyticsPayload = {
  schema_version: 1;
  event_type: PublicAnalyticsEventType;
  route: 'landing';
  build_id: string;
  device_class: 'unknown' | 'mobile' | 'tablet' | 'desktop';
  viewport_class: 'unknown' | 'narrow' | 'medium' | 'wide';
};

const ANALYTICS_ENDPOINT = './api/analytics/collect';
const BUILD_ID = 'landing-local';
const onceEvents = new Set<PublicAnalyticsEventType>();

function viewportClass(width: number): PublicAnalyticsPayload['viewport_class'] {
  if (!Number.isFinite(width) || width <= 0) return 'unknown';
  if (width < 600) return 'narrow';
  if (width < 1024) return 'medium';
  return 'wide';
}

function deviceClass(width: number): PublicAnalyticsPayload['device_class'] {
  if (!Number.isFinite(width) || width <= 0) return 'unknown';
  if (width < 600) return 'mobile';
  if (width < 900) return 'tablet';
  return 'desktop';
}

export function buildPublicAnalyticsPayload(eventType: PublicAnalyticsEventType): PublicAnalyticsPayload {
  const width = typeof window === 'undefined' ? 0 : window.innerWidth;
  return {
    schema_version: 1,
    event_type: eventType,
    route: 'landing',
    build_id: BUILD_ID,
    device_class: deviceClass(width),
    viewport_class: viewportClass(width),
  };
}

export function trackPublicEvent(eventType: PublicAnalyticsEventType, options: { once?: boolean } = {}): void {
  if (options.once && onceEvents.has(eventType)) return;
  if (options.once) onceEvents.add(eventType);
  if (typeof window === 'undefined' || typeof globalThis.fetch !== 'function') return;
  const payload = buildPublicAnalyticsPayload(eventType);
  void globalThis.fetch(ANALYTICS_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    keepalive: true,
  }).catch(() => undefined);
}
