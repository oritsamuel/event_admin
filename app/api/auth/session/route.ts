import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, decodeSession } from '../../../../lib/auth-session';

export function GET(request: NextRequest) {
  const context = decodeSession(request.cookies.get(COOKIE_NAME)?.value);
  if (!context) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }

  return NextResponse.json({ authenticated: true, ...context });
}
