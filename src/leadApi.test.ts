import { afterEach, describe, expect, it, vi } from 'vitest';
import { submitLead } from './leadApi';

afterEach(() => vi.unstubAllGlobals());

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
    expect(JSON.parse(vi.mocked(fetch).mock.calls[0][1]?.body as string)).toEqual(payload);
  });

  it('rejects missing or malformed endpoint responses honestly', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 200 })));
    await expect(submitLead(payload)).rejects.toThrow('malformed');
  });

  it('turns network failures into unavailable state', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await expect(submitLead(payload)).rejects.toThrow('unavailable');
  });
});
