import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, decodeSession } from '../../../lib/auth-session';
import { decryptQrFields } from '../../../lib/qr-decryption';
import { resolveBranchCode } from '../../../lib/resolve-auth-assignment';

const API_URL = process.env.HULUBEJE_LEGACY_API_BASE_URL;
const API_KEY = process.env.HULUBEJE_API_KEY;
const QR_DECRYPTION_PASSWORD = process.env.QR_DECRYPTION_PASSWORD;

export async function POST(request: NextRequest) {
  if (!API_URL) {
    return NextResponse.json({ success: false, error: 'Redemption service is not configured.' }, { status: 500 });
  }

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
    const { voucherId, cipherText } = body as { voucherId?: unknown; cipherText?: unknown };
    const redeemIdentifier = voucherId !== undefined && voucherId !== null
      ? String(voucherId).trim()
      : '';

    if (!redeemIdentifier) {
      return NextResponse.json(
        { success: false, error: 'Missing required field: voucherId' },
        { status: 400 }
      );
    }

    if (typeof cipherText !== 'string' || !cipherText.trim()) {
      return NextResponse.json(
        { success: false, error: 'A valid QR scan is required before redeeming this ticket.' },
        { status: 400 }
      );
    }

    if (!QR_DECRYPTION_PASSWORD) {
      return NextResponse.json({ success: false, error: 'QR decryption is not configured.' }, { status: 500 });
    }

    let decrypted;
    try {
      decrypted = await decryptQrFields(cipherText, QR_DECRYPTION_PASSWORD);
    } catch {
      return NextResponse.json(
        { success: false, error: 'The QR code could not be decrypted. Check that it is valid.' },
        { status: 400 }
      );
    }

    if (decrypted.voucherId !== redeemIdentifier) {
      return NextResponse.json({ success: false, error: 'The QR code does not match this ticket.' }, { status: 403 });
    }
    if (Number(decrypted.companyId) !== Number(companyId)) {
      return NextResponse.json({ success: false, error: 'This ticket belongs to a different company.' }, { status: 403 });
    }

    const assignedBranchMatches = [branchId, session.branchCode]
      .filter((value): value is string => Boolean(value))
      .some((value) => value.trim() === decrypted.branchId);
    if (!assignedBranchMatches) {
      return NextResponse.json({ success: false, error: 'This ticket belongs to a different branch in the same company.' }, { status: 403 });
    }

    const resolvedBranchCode = await resolveBranchCode(companyId, branchId);
    const branchCode = resolvedBranchCode || session.branchCode?.trim();
    if (!branchCode) {
      return NextResponse.json(
        { success: false, error: 'Unable to resolve the assigned branch code from Hulubeje.' },
        { status: 502 }
      );
    }

    try {
      const upstreamUrl = `${API_URL}/api/event/redeem_event_ticket?company=${encodeURIComponent(companyId)}&branchId=${encodeURIComponent(branchCode)}&voucherId=${encodeURIComponent(redeemIdentifier)}&phoneNumber=${encodeURIComponent(phoneNumber)}`;
      const storedToken = session.token.trim().replace(/^Bearer\s+/i, '');
      const authorization = `Bearer ${storedToken}`;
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
            Accept: 'application/json',
            'x-api-key': API_KEY,
            Authorization: authorization,
          },
          cache: 'no-store',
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
      let errorMessage = errorText;
      if (errorText) {
        try {
          const errorPayload = JSON.parse(errorText) as Record<string, unknown>;
          const errorMessages = Array.from(Object.entries(errorPayload))
            .filter(([key]) => /error.?messages?/i.test(key))
            .flatMap(([, value]) => Array.isArray(value) ? value : [value])
            .filter((value): value is string => typeof value === 'string');
          errorMessage = errorMessages.join(' ')
            || (typeof errorPayload.message === 'string' ? errorPayload.message : '')
            || (typeof errorPayload.error === 'string' ? errorPayload.error : '')
            || (typeof errorPayload.errorMessage === 'string' ? errorPayload.errorMessage : '')
            || errorText;
        } catch {
          // Keep the plain-text response as the error message.
        }
      }
      console.error('Redemption upstream error:', {
        status: response.status,
        statusText: response.statusText,
        body: errorText,
      });
      const diagnostic = response.status === 403
        ? 'The redemption service denied the logged-in user token or tenant assignment.'
        : errorMessage;
      return NextResponse.json(
        { success: false, error: diagnostic || `Redemption failed with HTTP ${response.status}.` },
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
