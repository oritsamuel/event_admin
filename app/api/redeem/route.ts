import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, decodeSession, verifyScanProof } from '../../../lib/auth-session';
import { resolveBranchCode } from '../../../lib/resolve-auth-assignment';

const API_URL = 'http://196.191.244.130:62626';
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
  const branchId = session.branchId;
  const phoneNumber = session.userCode?.trim();
  if (!phoneNumber) {
    return NextResponse.json(
      { success: false, error: 'The login session has no phone number. Please sign in again.' },
      { status: 401 }
    );
  }

  if (!companyId || !branchId) {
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
    const { voucherId, scanProof } = body as { voucherId?: unknown; scanProof?: unknown };
    const redeemIdentifier = voucherId !== undefined && voucherId !== null
      ? String(voucherId).trim()
      : '';

    if (!redeemIdentifier) {
      return NextResponse.json(
        { success: false, error: 'Missing required field: voucherId' },
        { status: 400 }
      );
    }

    const branchCode = await resolveBranchCode(companyId, branchId);
    if (!branchCode) {
      return NextResponse.json(
        { success: false, error: 'Unable to resolve the assigned branch code from Hulubeje.' },
        { status: 502 }
      );
    }

    if (
      typeof scanProof !== 'string'
      || !verifyScanProof(scanProof, {
        voucherId: redeemIdentifier,
        companyId,
        branchId: session.branchCode || branchId,
      })
    ) {
      return NextResponse.json(
        { success: false, error: 'Scan this ticket successfully before redeeming it.' },
        { status: 403 }
      );
    }

    try {
      const upstreamUrl = `${API_URL}/api/event/redeem_event_ticket?company=${encodeURIComponent(companyId)}&branchId=${encodeURIComponent(branchCode)}&voucherId=${encodeURIComponent(redeemIdentifier)}&phoneNumber=${encodeURIComponent(phoneNumber)}`;
      console.info('Redeeming ticket upstream:', {
        companyId,
        branchCode,
        voucherId: redeemIdentifier,
      });
      const response = await fetch(
        upstreamUrl,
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
        const responseText = await response.text();
        let redeemResult: Record<string, unknown> = {};
        try {
          redeemResult = responseText ? JSON.parse(responseText) as Record<string, unknown> : {};
        } catch {
          console.error('Redemption returned invalid JSON:', responseText);
          return NextResponse.json({ success: false, error: responseText || 'The redemption service returned an invalid response.' }, { status: 502 });
        }
        console.info('Redemption upstream response:', redeemResult);
        if (redeemResult.isSuccessful === false || redeemResult.success === false) {
          const errorMessages = Array.isArray(redeemResult.errorMessages)
            ? redeemResult.errorMessages.filter((message): message is string => typeof message === 'string')
            : [];
          const error = errorMessages.join(' ')
            || (typeof redeemResult.error === 'string' ? redeemResult.error : '')
            || (typeof redeemResult.message === 'string' ? redeemResult.message : '')
            || (typeof redeemResult.errorMessage === 'string' ? redeemResult.errorMessage : '')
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
      const cause = upstreamError instanceof Error ? upstreamError.cause : undefined;
      const causeCode = cause && typeof cause === 'object' && 'code' in cause && typeof cause.code === 'string'
        ? cause.code
        : undefined;
      console.error('Redemption service request failed before an HTTP response:', {
        name: upstreamError instanceof Error ? upstreamError.name : 'UnknownError',
        message: upstreamError instanceof Error ? upstreamError.message : 'Unknown redemption request error.',
        causeCode,
      });
      return NextResponse.json(
        {
          success: false,
          error: causeCode
            ? `Unable to reach redemption service (${causeCode}).`
            : upstreamError instanceof Error
              ? upstreamError.message
              : 'Redemption service unavailable.',
        },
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
