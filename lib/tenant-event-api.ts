import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, decodeSession } from './auth-session';

const EVENT_API_BASE_URL = process.env.HULUBEJE_API_BASE_URL
  ? `${process.env.HULUBEJE_API_BASE_URL}/api/event`
  : '';

function recordOf(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function valueFor(record: Record<string, unknown> | null, ...keys: string[]) {
  if (!record) return undefined;
  const actualKey = Object.keys(record).find((key) =>
    keys.some((wanted) => wanted.toLowerCase() === key.toLowerCase())
  );
  return actualKey ? record[actualKey] : undefined;
}

function errorMessage(payload: unknown, fallback: string) {
  const record = recordOf(payload);
  const messages = valueFor(record, 'ErrorMessages');
  if (Array.isArray(messages)) {
    const message = messages.filter((item): item is string => typeof item === 'string').join(' ');
    if (message) return message;
  }

  const message = valueFor(record, 'Message', 'Error', 'Title');
  return typeof message === 'string' && message.trim() ? message : fallback;
}

function isAuthenticationFailure(message: string) {
  return /\b(jwt|token|authentication|authorization|unauthorized)\b/i.test(message)
    && /\b(expired|invalid|missing|unauthorized|failed|required)\b/i.test(message);
}

function failure(message: string, status: number, clearSession = false) {
  const response = NextResponse.json({ success: false, error: message }, { status });
  if (clearSession) response.cookies.delete(COOKIE_NAME);
  return response;
}

export async function forwardTenantEventRequest(
  request: NextRequest,
  endpoint: string,
  parameters: URLSearchParams = new URLSearchParams()
) {
  const session = decodeSession(request.cookies.get(COOKIE_NAME)?.value);
  if (!session) return failure('Authentication required. Please sign in again.', 401, true);

  const companyId = session.companyId?.trim();
  const branchId = (session.branchId ?? session.branchCode)?.trim();
  if (!companyId || !branchId) {
    return failure('Company and branch assignment are required.', 403);
  }

  const token = session.token?.trim();
  if (!token) return failure('Your login token is missing. Please sign in again.', 401, true);

  if (!process.env.HULUBEJE_API_BASE_URL) return failure('HULUBEJE_API_BASE_URL is not configured.', 500);

  const apiKey = process.env.HULUBEJE_API_KEY;
  if (!apiKey) return failure('HULUBEJE_API_KEY is not configured.', 500);

  const upstreamUrl = new URL(`${EVENT_API_BASE_URL}/${endpoint}`);
  parameters.forEach((value, key) => upstreamUrl.searchParams.set(key, value));
  upstreamUrl.searchParams.set('company', companyId);
  upstreamUrl.searchParams.set('branchId', branchId);

  try {
    const upstreamResponse = await fetch(upstreamUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'x-api-key': apiKey,
        Authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
    });
    const responseText = await upstreamResponse.text();
    let payload: unknown;

    try {
      payload = responseText ? JSON.parse(responseText) as unknown : null;
    } catch {
      payload = null;
    }

    const fallback = responseText && !recordOf(payload)
      ? responseText
      : `Event API request failed with HTTP ${upstreamResponse.status}.`;
    const message = errorMessage(payload, fallback);

    if (!upstreamResponse.ok) {
      return failure(message, upstreamResponse.status, upstreamResponse.status === 401);
    }

    const responseRecord = recordOf(payload);
    const isSuccessful = valueFor(responseRecord, 'IsSuccessful');
    if (typeof isSuccessful !== 'boolean') {
      return failure('Unexpected response format from the event API.', 502);
    }
    if (!isSuccessful) {
      const wrapperMessage = errorMessage(payload, 'The event API reported a failure.');
      const authFailure = isAuthenticationFailure(wrapperMessage);
      return failure(wrapperMessage, authFailure ? 401 : 502, authFailure);
    }

    const dataKey = responseRecord && Object.keys(responseRecord).find((key) => key.toLowerCase() === 'data');
    if (!responseRecord || !dataKey) {
      return failure('The event API response is missing its data field.', 502);
    }

    return NextResponse.json({ success: true, data: responseRecord[dataKey] ?? null });
  } catch {
    return failure('Unable to reach the event API. Please try again.', 502);
  }
}