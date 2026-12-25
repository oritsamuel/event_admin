import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, createScanProof, decodeSession } from '../../../../lib/auth-session';

const API_URL = `${process.env.HULUBEJE_LEGACY_API_BASE_URL ?? ''}/api/event/get_saved_event_txns`;
const API_KEY = process.env.HULUBEJE_API_KEY;
const QR_DECRYPTION_PASSWORD = process.env.QR_DECRYPTION_PASSWORD;

async function decryptQr(cipherText: string, password: string) {
  const parts = cipherText.trim().split(',');
  const payload = parts.length > 1 ? parts[parts.length - 1] : parts[0];
  const binary = atob(payload);
  const data = Uint8Array.from(binary, (character) => character.charCodeAt(0));

  if (data.length < 28) {
    throw new Error('Invalid QR ciphertext');
  }

  const keyBytes = new TextEncoder().encode(password);
  if (keyBytes.length !== 16) {
    throw new Error('Invalid QR decryption key');
  }

  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['decrypt']);
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: data.slice(0, 12), tagLength: 128 },
    key,
    data.slice(12),
  );

  return new TextDecoder().decode(plaintext);
}

function getTransactions(payload: unknown): Record<string, unknown>[] {
  if (!payload || typeof payload !== 'object') {
    return [];
  }

  if (Array.isArray(payload)) {
    return payload.filter((value): value is Record<string, unknown> => !!value && typeof value === 'object');
  }

  const response = payload as Record<string, unknown>;
  const list = [response.data, response.items, response.transactions, response.result]
    .find((value) => Array.isArray(value));

  return Array.isArray(list)
    ? list.filter((value): value is Record<string, unknown> => !!value && typeof value === 'object')
    : [];
}

function getValue(item: Record<string, unknown>, ...keys: string[]) {
  const actualKey = Object.keys(item).find((candidate) =>
    keys.some((key) => candidate.toLowerCase() === key.toLowerCase())
  );
  return actualKey ? item[actualKey] : undefined;
}

export async function POST(request: NextRequest) {
  if (!process.env.HULUBEJE_LEGACY_API_BASE_URL) {
    return NextResponse.json({ success: false, error: 'Ticket lookup is not configured.' }, { status: 500 });
  }

  if (!QR_DECRYPTION_PASSWORD) {
    return NextResponse.json({ success: false, error: 'QR decryption is not configured.' }, { status: 500 });
  }

  if (!API_KEY) {
    return NextResponse.json({ success: false, error: 'Ticket lookup is not configured.' }, { status: 500 });
  }

  const session = decodeSession(request.cookies.get(COOKIE_NAME)?.value);
  if (!session?.token) {
    return NextResponse.json({ success: false, error: 'Authentication token is missing. Please sign in again.' }, { status: 401 });
  }

  const companyId = session.companyId;
  const branchId = session.branchId ?? session.branchCode;
  const branchCode = session.branchCode;
  if (!companyId || !branchId) {
    return NextResponse.json(
      { success: false, error: 'Company and branch assignment are missing from the login session.' },
      { status: 403 }
    );
  }

  let cipherText: unknown;
  try {
    const body = await request.json() as { cipherText?: unknown };
    cipherText = body.cipherText;
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid QR scan request.' }, { status: 400 });
  }

  if (typeof cipherText !== 'string' || !cipherText.trim()) {
    return NextResponse.json({ success: false, error: 'No QR code content was received.' }, { status: 400 });
  }

  let fields: string[];
  try {
    fields = (await decryptQr(cipherText, QR_DECRYPTION_PASSWORD)).trim().split(',').map((field) => field.trim());
  } catch {
    return NextResponse.json(
      { success: false, error: 'The QR code could not be decrypted. Check that it is valid and the decryption password is configured correctly.' },
      { status: 400 },
    );
  }

  const [prefix, voucherId, qrCompanyId, qrBranchId] = fields;
  if (
    fields.length !== 4 ||
    !prefix ||
    !voucherId ||
    /[\u0000-\u001F,]/.test(voucherId) ||
    !/^\d+$/.test(qrCompanyId || '') ||
    !/^\d+$/.test(qrBranchId || '') ||
    Number(qrCompanyId) <= 0 ||
    Number(qrBranchId) <= 0
  ) {
    return NextResponse.json({ success: false, error: 'The decrypted QR data has an invalid format.' }, { status: 400 });
  }

  if (Number(qrCompanyId) !== Number(companyId)) {
    return NextResponse.json(
      { success: false, error: 'This ticket belongs to a different company.' },
      { status: 403 }
    );
  }

  const assignedBranchMatches = [branchId, branchCode]
    .filter((value): value is string => Boolean(value))
    .some((value) => value.trim() === qrBranchId);
  if (!assignedBranchMatches) {
    return NextResponse.json(
      { success: false, error: 'This ticket belongs to a different branch in the same company.' },
      { status: 403 }
    );
  }

  const upstreamUrl = new URL(API_URL);
  upstreamUrl.searchParams.set('company', companyId);
  upstreamUrl.searchParams.set('branchId', branchId);

  try {
    const response = await fetch(upstreamUrl, {
      method: 'GET',
      headers: {
        'x-api-key': API_KEY,
        Authorization: `Bearer ${session.token}`,
        Accept: 'application/json',
      },
      cache: 'no-store',
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`Ticket lookup API error: ${response.status} ${response.statusText}`, errorText);
      return NextResponse.json(
        { success: false, error: errorText || `Ticket lookup failed with HTTP ${response.status}.` },
        { status: response.status }
      );
    }

    const payload: unknown = await response.json();
    if (
      payload &&
      typeof payload === 'object' &&
      ('success' in payload && payload.success === false || 'isSuccessful' in payload && payload.isSuccessful === false)
    ) {
      return NextResponse.json({ success: false, error: 'The event service could not retrieve these transactions.' }, { status: 502 });
    }

    const matchingTransaction = getTransactions(payload).find((transaction) => {
      const id = String(getValue(transaction, 'voucherId', 'voucher_id') ?? '').trim();
      return id.toLowerCase() === voucherId.toLowerCase();
    });

    if (!matchingTransaction) {
      return NextResponse.json(
        { success: false, error: 'No ticket was found for this voucher in the signed-in company and branch.' },
        { status: 404 }
      );
    }

    const scanProof = createScanProof({
      voucherId,
      companyId,
      branchId: session.branchCode || branchId,
    });
    return NextResponse.json({ success: true, data: matchingTransaction, scanProof });
  } catch {
    return NextResponse.json({ success: false, error: 'Could not reach the event service. Please try again.' }, { status: 502 });
  }
}