import { afterEach, describe, expect, it, vi } from 'vitest';
import { LeadSubmissionError, submitLead } from './leadApi';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('lead endpoint adapter', () => {
  const payload = {
    request: 'Automatizace',
    email: 'a@b.cz',
    phone: '+420 123 456 789',
    details: 'Důležitý kontext',
    privacy_notice_acknowledged: true as const,
  };

  it('accepts only a confirmed sent response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'sent' }), { status: 200 })));
    await expect(submitLead(payload)).resolves.toEqual({ status: 'sent' });
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe('./api/lead');
    expect(JSON.parse(vi.mocked(fetch).mock.calls[0][1]?.body as string)).toEqual(payload);
    expect(vi.mocked(fetch).mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it('rejects missing or malformed endpoint responses honestly', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 200 })));
    await expect(submitLead(payload)).rejects.toThrow('malformed');
  });

  it('turns network failures into unavailable state', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await expect(submitLead(payload)).rejects.toEqual(new LeadSubmissionError('unavailable'));
  });

  it.each([
    [422, 'invalid_request'],
    [429, 'rate_limited'],
    [503, 'unavailable'],
  ] as const)('preserves the explicit API error code for HTTP %s', async (status, code) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'error', code }), { status })));
    await expect(submitLead(payload)).rejects.toEqual(new LeadSubmissionError(code));
  });

  it('aborts a request that does not settle within twenty seconds', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    })));

    const rejection = expect(submitLead(payload)).rejects.toEqual(new LeadSubmissionError('timeout'));
    await vi.advanceTimersByTimeAsync(20_000);
    await rejection;
  });
});
