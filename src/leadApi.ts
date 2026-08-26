export type LeadPayload = {
  request: string;
  email: string;
  phone?: string;
  details?: string;
  privacy_notice_acknowledged: true;
};

export type LeadResult = { status: 'sent'; reference?: string };

function isLeadResult(value: unknown): value is LeadResult {
  if (typeof value !== 'object' || value === null || !('status' in value)) return false;
  return (value as { status?: unknown }).status === 'sent';
}

export async function submitLead(payload: LeadPayload): Promise<LeadResult> {
  let response: Response;
  try {
    response = await fetch('/api/lead', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error('unavailable');
  }
  if (!response.ok) throw new Error('unavailable');
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error('malformed');
  }
  if (!isLeadResult(body)) throw new Error('malformed');
  return body;
}
