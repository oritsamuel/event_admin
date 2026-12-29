import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, decodeSession, encodeSession } from '../../../../lib/auth-session';
import { resolveAuthAssignment } from '../../../../lib/resolve-auth-assignment';
import { decodeTenantAssignment } from '../../../../lib/tenant-link';

function scalar(record: unknown, keys: string[]) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return undefined;

  for (const [key, value] of Object.entries(record)) {
    if (keys.some((wanted) => wanted.toLowerCase() === key.toLowerCase())) {
      if (typeof value === 'string' || typeof value === 'number') return String(value);
    }
  }
  return undefined;
}

export async function GET(request: NextRequest) {
  const tenantData = request.nextUrl.searchParams.get('data');
  const tenantAssignment = tenantData ? decodeTenantAssignment(tenantData) : null;
  if (tenantData && !tenantAssignment) {
    return NextResponse.json({ authenticated: false }, { status: 400 });
  }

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

  const publicUser = {
    firstName: scalar(updatedContext.user, ['firstName', 'givenName']),
    middleName: scalar(updatedContext.user, ['middleName']),
    lastName: scalar(updatedContext.user, ['lastName', 'surname', 'familyName']),
    fullName: scalar(updatedContext.user, ['fullName', 'name', 'userName', 'username']),
  };

  const response = NextResponse.json({
    authenticated: true,
    user: publicUser,
    companyId: updatedContext.companyId,
    companyName: updatedContext.companyName,
    branchId: updatedContext.branchId,
    branchCode: updatedContext.branchCode,
    tenantMatches: !tenantAssignment || (
      String(updatedContext.companyId ?? '').trim() === tenantAssignment.companyId &&
      String(updatedContext.branchId ?? updatedContext.branchCode ?? '').trim() === tenantAssignment.branchId
    ),
  });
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
