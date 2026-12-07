import { NextRequest, NextResponse } from 'next/server';
import { forwardTenantEventRequest } from '../../../../lib/tenant-event-api';

export async function GET(request: NextRequest) {
  const customerId = request.nextUrl.searchParams.get('customerId')?.trim();
  if (!customerId) {
    return NextResponse.json({ success: false, error: 'customerId is required.' }, { status: 400 });
  }

  return forwardTenantEventRequest(
    request,
    'get_customer_bookings',
    new URLSearchParams({ customerId })
  );
}