import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, decodeSession } from '../../../lib/auth-session';

const API_URL = 'http://196.191.244.136:8090';
const API_KEY = process.env.HULUBEJE_API_KEY;

export async function POST(request: NextRequest) {
  const session = decodeSession(request.cookies.get(COOKIE_NAME)?.value);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
  }

  if (!session.token) {
    return NextResponse.json(
      { success: false, error: 'The login session has no API token. Please sign in again.' },
      { status: 401 }
    );
  }

  const companyId = session.companyId;
  const branchCode = session.branchCode;
  const userId = session.userId;
  if (!companyId || !branchCode) {
    return NextResponse.json({ success: false, error: 'Company and branch code assignments are required.' }, { status: 403 });
  }

  if (!API_KEY) {
    return NextResponse.json(
      { success: false, error: 'HULUBEJE_API_KEY is not configured.' },
      { status: 500 }
    );
  }

  try {
    const body = await request.json();
    const { voucherId, voucherCode } = body as { voucherId?: unknown; voucherCode?: unknown };
    const redeemIdentifier = voucherId !== undefined && voucherId !== null && String(voucherId).trim()
      ? String(voucherId).trim()
      : voucherCode !== undefined && voucherCode !== null
        ? String(voucherCode).trim()
        : '';

    if (!redeemIdentifier) {
      return NextResponse.json(
        { success: false, error: 'Missing required field: voucherId or voucherCode' },
        { status: 400 }
      );
    }

    try {
      const response = await fetch(
        `${API_URL}/api/event/redeem_event_ticket?company=${encodeURIComponent(companyId)}&branchId=${encodeURIComponent(branchCode)}&voucherId=${encodeURIComponent(redeemIdentifier)}${userId ? `&userId=${encodeURIComponent(userId)}` : ''}`,
        {
          method: 'GET',
          headers: {
            'x-api-key': API_KEY,
            Authorization: `Bearer ${session.token}`,
            'Content-Type': 'application/json',
          },
        }
      );

      if (response.ok) {
        const redeemResult = await response.json() as Record<string, unknown>;
        if (redeemResult.isSuccessful === false || redeemResult.success === false) {
          const errorMessages = Array.isArray(redeemResult.errorMessages)
            ? redeemResult.errorMessages.filter((message): message is string => typeof message === 'string')
            : [];
          const error = errorMessages.join(' ')
            || (typeof redeemResult.error === 'string' ? redeemResult.error : '')
            || (typeof redeemResult.message === 'string' ? redeemResult.message : '')
            || 'The redemption service could not redeem this ticket.';

          return NextResponse.json({ success: false, error }, { status: 502 });
        }

        return NextResponse.json({ success: true, data: redeemResult });
      }

      const errorText = await response.text();
      return NextResponse.json(
        { success: false, error: errorText || `Redemption failed with HTTP ${response.status}.` },
        { status: response.status || 502 }
      );
    } catch (upstreamError) {
      return NextResponse.json(
        { success: false, error: upstreamError instanceof Error ? upstreamError.message : 'Redemption service unavailable.' },
        { status: 502 }
      );
    }
  } catch (error) {
    console.error('Failed to redeem ticket:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to redeem ticket' },
      { status: 500 }
    );
  }
}
