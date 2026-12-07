import { NextRequest, NextResponse } from 'next/server';
import { forwardTenantEventRequest } from '../../../../lib/tenant-event-api';

const SORT_FIELDS = new Set(['name', 'bookings', 'tickets', 'totalspent', 'lastbooking']);

function recordOf(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function valueFor(record: Record<string, unknown> | null, name: string) {
  if (!record) return undefined;
  const actualKey = Object.keys(record).find((key) => key.toLowerCase() === name.toLowerCase());
  return actualKey ? record[actualKey] : undefined;
}

async function addRedeemedTicketCounts(request: NextRequest, data: unknown) {
  const directory = recordOf(data);
  const itemsKey = directory && Object.keys(directory).find((key) => key.toLowerCase() === 'items');
  const items = itemsKey && directory ? directory[itemsKey] : undefined;
  if (!directory || !itemsKey || !Array.isArray(items)) return data;
  const customerItems = items as unknown[];

  const counts: Array<number | null> = new Array(customerItems.length).fill(null);
  let nextIndex = 0;

  async function loadCounts() {
    while (true) {
      const index = nextIndex++;
      if (index >= customerItems.length) return;

      const customerId = valueFor(recordOf(customerItems[index]), 'CustomerId');
      if (customerId === null || customerId === undefined || String(customerId).trim() === '') continue;

      try {
        const response = await forwardTenantEventRequest(
          request,
          'get_customer_bookings',
          new URLSearchParams({ customerId: String(customerId) })
        );
        if (!response.ok) continue;

        const payload: { success?: unknown; data?: unknown } | null = await response.json().catch(() => null);
        if (payload?.success !== true || !Array.isArray(payload.data)) continue;

        counts[index] = payload.data.reduce((total, booking) => {
          const entry = recordOf(booking);
          const state = String(valueFor(entry, 'State') ?? '').toLowerCase();
          const quantity = Number(valueFor(entry, 'Quantity'));
          return state.includes('redeem') && Number.isFinite(quantity) ? total + quantity : total;
        }, 0);
      } catch {
        counts[index] = null;
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(4, customerItems.length) }, () => loadCounts()));

  return {
    ...directory,
    [itemsKey]: customerItems.map((item, index) => {
      const customer = recordOf(item);
      return customer ? { ...customer, RedeemedTickets: counts[index] } : item;
    }),
  };
}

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

  const response = await forwardTenantEventRequest(request, 'get_customers', parameters);
  if (!response.ok) return response;

  const payload = recordOf(await response.json().catch(() => null));
  if (!payload || payload.success !== true) {
    return NextResponse.json(payload ?? { success: false, error: 'Unexpected customer response.' }, { status: response.status });
  }

  return NextResponse.json({
    ...payload,
    data: await addRedeemedTicketCounts(request, payload.data),
  });
}