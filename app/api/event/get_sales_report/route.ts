import { NextRequest, NextResponse } from 'next/server';
import { forwardTenantEventRequest } from '../../../../lib/tenant-event-api';

const ALLOWED_DAYS = new Set(['7', '14', '30']);

export async function GET(request: NextRequest) {
  const search = request.nextUrl.searchParams;
  const days = search.get('days') || '30';
  if (!ALLOWED_DAYS.has(days)) {
    return NextResponse.json({ success: false, error: 'Days must be 7, 14, or 30.' }, { status: 400 });
  }

  const parameters = new URLSearchParams({ days });
  const eventId = search.get('eventId')?.trim();
  if (eventId) parameters.set('eventId', eventId);

  return forwardTenantEventRequest(request, 'get_sales_report', parameters);
}