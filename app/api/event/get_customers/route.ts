import { NextRequest, NextResponse } from 'next/server';
import { forwardTenantEventRequest } from '../../../../lib/tenant-event-api';

const SORT_FIELDS = new Set(['name', 'bookings', 'tickets', 'totalspent', 'lastbooking']);

function parsePositiveInteger(value: string | null, fallback: number) {
  if (value === null) return fallback;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

export async function GET(request: NextRequest) {
  const search = request.nextUrl.searchParams;
  const searchTerm = search.get('search')?.trim() ?? '';
  if (searchTerm.length > 100) {
    return NextResponse.json({ success: false, error: 'Search must be 100 characters or fewer.' }, { status: 400 });
  }

  const sortBy = search.get('sortBy')?.trim() || 'totalSpent';
  if (!SORT_FIELDS.has(sortBy.toLowerCase())) {
    return NextResponse.json({ success: false, error: 'Unsupported customer sort field.' }, { status: 400 });
  }

  const sortDir = (search.get('sortDir') || 'desc').toLowerCase();
  if (sortDir !== 'asc' && sortDir !== 'desc') {
    return NextResponse.json({ success: false, error: 'sortDir must be asc or desc.' }, { status: 400 });
  }

  const page = parsePositiveInteger(search.get('page'), 1);
  const requestedPageSize = parsePositiveInteger(search.get('pageSize'), 25);
  if (page === null || requestedPageSize === null) {
    return NextResponse.json({ success: false, error: 'page and pageSize must be positive integers.' }, { status: 400 });
  }

  const parameters = new URLSearchParams({
    sortBy,
    sortDir,
    page: String(page),
    pageSize: String(Math.min(requestedPageSize, 100)),
  });
  if (searchTerm) parameters.set('search', searchTerm);

  return forwardTenantEventRequest(request, 'get_customers', parameters);
}