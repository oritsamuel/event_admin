import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, decodeSession, encodeSession } from '../../../../lib/auth-session';
import { resolveAuthAssignment } from '../../../../lib/resolve-auth-assignment';

export async function GET(request: NextRequest) {
  const context = decodeSession(request.cookies.get(COOKIE_NAME)?.value);
  if (!context) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }

  let updatedContext = context;
  if (!context.companyName && context.companyId) {
    const assignment = await resolveAuthAssignment({
      companyId: context.companyId,
      merchantId: context.merchantId,
      branchId: context.branchId,
      branchCode: context.branchCode,
    });
    updatedContext = { ...context, ...assignment };
  }

  const response = NextResponse.json({ authenticated: true, ...updatedContext });
  if (!context.companyName && updatedContext.companyName) {
    response.cookies.set(COOKIE_NAME, encodeSession(updatedContext), {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 8,
    });
  }

  return response;
}
