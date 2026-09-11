/* @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildPublicAnalyticsPayload, trackPublicEvent } from './analyticsClient';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('anonymous public analytics client', () => {
  it('builds only coarse, allowlisted dimensions', () => {
    vi.stubGlobal('fetch', vi.fn());
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 });
    expect(buildPublicAnalyticsPayload('page_loaded')).toEqual({
      schema_version: 1,
      event_type: 'page_loaded',
      route: 'landing',
      build_id: 'landing-local',
      device_class: 'mobile',
      viewport_class: 'narrow',
    });
  });

  it('sends best-effort events and deduplicates one-shot events', () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('', { status: 202 }));
    vi.stubGlobal('fetch', fetchMock);
    trackPublicEvent('cta_started', { once: true });
    trackPublicEvent('cta_started', { once: true });
    trackPublicEvent('contact_mailto_clicked');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toMatchObject({ event_type: 'cta_started', route: 'landing' });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body as string)).toMatchObject({ event_type: 'contact_mailto_clicked', route: 'landing' });
  });
});
