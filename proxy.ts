import { NextResponse, type NextRequest } from 'next/server';
import { decodeTenantAssignment } from './lib/tenant-link';

export function proxy(request: NextRequest) {
  const data = request.nextUrl.searchParams.get('data');
  if (!data) {
    if (request.nextUrl.pathname === '/' && !request.cookies.has('hulubeje_session')) {
      return NextResponse.redirect(new URL('/login', request.url));
    }
    return NextResponse.next();
  }

  const tenantAssignment = decodeTenantAssignment(data);
  if (!tenantAssignment) return new NextResponse(null, { status: 404 });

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