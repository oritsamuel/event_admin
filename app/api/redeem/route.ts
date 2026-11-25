import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, decodeSession } from '../../../lib/auth-session';

const API_URL = 'http://196.191.244.130:33333';
const API_KEY = process.env.HULUBEJE_API_KEY;

function scalarUserId(user: Record<string, unknown>) {
  const keys = ['id', 'userId', 'userID', 'adminId', 'accountId'];
  for (const [key, value] of Object.entries(user)) {
    if (keys.some((wanted) => wanted.toLowerCase() === key.toLowerCase()) && value !== null && value !== undefined) {
      return String(value);
    }
  }
  throw new Error('Authenticated user ID is missing from the login response.');
}

export async function POST(request: NextRequest) {
  const session = decodeSession(request.cookies.get(COOKIE_NAME)?.value);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
  }

  const company = session.companyId;
  const branchId = session.branchCode ?? session.branchId;
  if (!company || !branchId) {
    return NextResponse.json({ success: false, error: 'Company and branch assignment are required.' }, { status: 403 });
  }

  if (!API_KEY) {
    return NextResponse.json(
      { success: false, error: 'HULUBEJE_API_KEY is not configured.' },
      { status: 500 }
    );
  }

  try {
    const body = await request.json();
    const { voucherId } = body as { voucherId?: unknown };

    if ((typeof voucherId !== 'string' && typeof voucherId !== 'number') || String(voucherId).trim() === '') {
      return NextResponse.json(
        { success: false, error: 'Missing required field: voucherId' },
        { status: 400 }
      );
    }

    let actorId: string;
    try {
      actorId = scalarUserId(session.user);
    } catch (error) {
      return NextResponse.json(
        { success: false, error: error instanceof Error ? error.message : 'Authenticated user ID is unavailable.' },
        { status: 403 }
      );
    }

    try {
      const response = await fetch(
        `${API_URL}/api/event/redeem_event_ticket?company=${encodeURIComponent(company)}&branchId=${encodeURIComponent(branchId)}&voucherId=${encodeURIComponent(voucherId)}&userId=${encodeURIComponent(actorId)}`,
        {
          method: 'GET',
          headers: {
            'x-api-key': API_KEY,
            'Content-Type': 'application/json',
          },
        }
      );

      if (response.ok) {
        const redeemResult = await response.json();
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
