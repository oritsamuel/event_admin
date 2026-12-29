import { NextResponse, type NextRequest } from 'next/server';
import { COOKIE_NAME, decodeSession } from './lib/auth-session';
import { decodeTenantAssignment } from './lib/tenant-link';

export function proxy(request: NextRequest) {
  const data = request.nextUrl.searchParams.get('data');
  const session = decodeSession(request.cookies.get(COOKIE_NAME)?.value);
  if (!data) {
    if (request.nextUrl.pathname === '/' && !request.cookies.has('hulubeje_session')) {
      return NextResponse.redirect(new URL('/login', request.url));
    }
    return NextResponse.next();
  }

  const tenantAssignment = decodeTenantAssignment(data);
  if (!tenantAssignment) return new NextResponse(null, { status: 404 });

  if (
    request.nextUrl.pathname === '/' &&
    session &&
    (session.companyId?.trim() !== tenantAssignment.companyId ||
      (session.branchId ?? session.branchCode)?.trim() !== tenantAssignment.branchId)
  ) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('data', data);
    return NextResponse.redirect(loginUrl);
  }

  if (request.nextUrl.pathname === '/' && !request.cookies.has('hulubeje_session')) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('data', data!);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/', '/login'],
};