export type LeadPayload = {
  request: string;
  email: string;
  phone?: string;
  details?: string;
  website?: string;
  privacy_notice_acknowledged: true;
};

export type LeadResult = { status: 'sent'; reference?: string };

export type LeadErrorCode = 'invalid_request' | 'rate_limited' | 'timeout' | 'unavailable' | 'malformed';

export class LeadSubmissionError extends Error {
  constructor(public readonly code: LeadErrorCode) {
    super(code);
    this.name = 'LeadSubmissionError';
  }
}

const REQUEST_TIMEOUT_MS = 20_000;

function isLeadResult(value: unknown): value is LeadResult {
  if (typeof value !== 'object' || value === null || !('status' in value)) return false;
  const result = value as { status?: unknown; reference?: unknown };
  return result.status === 'sent'
    && (result.reference === undefined || typeof result.reference === 'string');
}

function readErrorCode(value: unknown): LeadErrorCode | null {
  if (typeof value !== 'object' || value === null) return null;
  const code = (value as { code?: unknown }).code;
  return code === 'invalid_request' || code === 'rate_limited' || code === 'unavailable'
    ? code
    : null;
}

export async function submitLead(payload: LeadPayload): Promise<LeadResult> {
  const controller = new AbortController();
  const timeout = globalThis.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch('./api/lead', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (error) {
    throw new LeadSubmissionError(error instanceof DOMException && error.name === 'AbortError' ? 'timeout' : 'unavailable');
  } finally {
    globalThis.clearTimeout(timeout);
  }
  if (!response.ok) {
    let errorBody: unknown;
    try {
      errorBody = await response.json();
    } catch {
      throw new LeadSubmissionError('unavailable');
    }
    throw new LeadSubmissionError(readErrorCode(errorBody) ?? 'unavailable');
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new LeadSubmissionError('malformed');
  }
  if (!isLeadResult(body)) throw new LeadSubmissionError('malformed');
  return body;
}
