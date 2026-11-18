import { NextRequest, NextResponse } from 'next/server';

const API_URL = 'http://196.191.244.136:7012/api/VwEcommerceOrderView/dynamic';

function getValue(item: Record<string, unknown>, ...keys: string[]) {
  for (const key of keys) {
    const actualKey = Object.keys(item).find((candidate) => candidate.toLowerCase() === key.toLowerCase());
    if (actualKey && item[actualKey] !== null && item[actualKey] !== undefined) {
      return item[actualKey];
    }
  }
  return undefined;
}

function buildSummary(transactions: Array<Record<string, unknown>>) {
  const totalRevenue = transactions.reduce((sum, transaction) => sum + (Number(transaction.totalAmount ?? transaction.totalPrice ?? 0) || 0), 0);
  const totalBookings = transactions.reduce((sum, transaction) => sum + (Number(transaction.quantity ?? transaction.qty ?? 1) || 0), 0);
  const totalRedeemed = transactions
    .filter((transaction) => String(transaction.status ?? transaction.state ?? '').toLowerCase().includes('redeem'))
    .reduce((sum, transaction) => sum + (Number(transaction.quantity ?? transaction.qty ?? 1) || 0), 0);
  const notRedeemed = totalBookings - totalRedeemed;

  return {
    totalRevenue,
    totalBookings,
    totalRedeemed,
    redeemedPercent: totalBookings > 0 ? Number(((totalRedeemed / totalBookings) * 100).toFixed(1)) : 0,
    notRedeemed,
    notRedeemedPercent: totalBookings > 0 ? Number((((totalBookings - totalRedeemed) / totalBookings) * 100).toFixed(1)) : 0,
  };
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const branchId = searchParams.get('branchId') ?? '41810';

  const upstreamUrl = new URL(API_URL);
  upstreamUrl.searchParams.set('voucherDefinition', '444');
  upstreamUrl.searchParams.set('TrxTypeId', '1990');
  upstreamUrl.searchParams.set('OriginConsigneeUnitId', branchId);
  const start = searchParams.get('start');
  const end = searchParams.get('end');
  if (start) upstreamUrl.searchParams.set(':IssuedDate', start);
  if (end) upstreamUrl.searchParams.set('IssuedDate:', end);

  try {
    const upstreamResponse = await fetch(upstreamUrl.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });

    const responseText = await upstreamResponse.text();

    if (!upstreamResponse.ok) {
      return NextResponse.json(
        {
          success: false,
          error: responseText || `Event transactions request failed with HTTP ${upstreamResponse.status}${upstreamResponse.statusText ? ` ${upstreamResponse.statusText}` : ''}.`,
        },
        { status: upstreamResponse.status }
      );
    }

    const payload: unknown = JSON.parse(responseText || 'null');
    if (
      payload &&
      typeof payload === 'object' &&
      !Array.isArray(payload) &&
      ('success' in payload && payload.success === false || 'isSuccessful' in payload && payload.isSuccessful === false)
    ) {
      const error = 'error' in payload ? String(payload.error) : 'The transactions service reported a failure.';
      return NextResponse.json({ success: false, error }, { status: 502 });
    }

    const responsePayload = payload && typeof payload === 'object' ? payload as Record<string, unknown> : null;
    const rawTransactions = Array.isArray(payload)
      ? payload
      : [responsePayload?.data, responsePayload?.items, responsePayload?.transactions, responsePayload?.result]
        .find((value) => Array.isArray(value)) ?? [];
    const normalizedTransactions = rawTransactions
      .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
      .map((item) => ({
      ...item,
      customerName: getValue(item, 'ticketHolder', 'customerName', 'customer_name', 'consigneeName', 'name') ?? 'N/A',
      customerContact: getValue(item, 'ticketHolderPhone', 'customerContact', 'customer_contact', 'contact', 'phone') ?? 'N/A',
      voucherCode: getValue(item, 'voucherCode', 'voucher_code', 'code') ?? 'N/A',
      bookingDateTime: getValue(item, 'issuedDate', 'bookingDateTime', 'booking_date', 'createdDate') ?? new Date().toISOString(),
      eventName: getValue(item, 'eventName', 'event_name', 'event') ?? 'N/A',
      eventOrganizer: getValue(item, 'eventOrganizerName', 'eventOrganizer', 'organizer_name', 'organizer') ?? 'N/A',
      eventDateTime: getValue(item, 'eventStartDate', 'eventDateTime', 'event_date') ?? new Date().toISOString(),
      paymentPhone: getValue(item, 'ticketHolderPhone', 'paymentPhone', 'payment_phone', 'phone') ?? 'N/A',
      paymentMethod: getValue(item, 'paymentMethod', 'payment_method', 'paymentMethodDesc') ?? 'Unknown',
      paymentReference: getValue(item, 'paymentReference', 'payment_ref', 'paymentRefNumber', 'reference') ?? 'N/A',
      totalPrice: Number(getValue(item, 'totalAmount', 'totalPrice', 'grandTotal', 'total', 'price') ?? 0) || 0,
      quantity: Number(getValue(item, 'quantity', 'qty') ?? 1) || 1,
      status: String(getValue(item, 'status', 'state', 'statusName', 'lastStateDesc') ?? 'Booked'),
      ticketType: String(getValue(item, 'ticketType', 'ticket_type') ?? 'Regular'),
      invitedToName: getValue(item, 'invitedToName', 'invited_name') ?? '',
      invitedContact: getValue(item, 'invitedContact', 'invited_contact') ?? '',
      id: String(getValue(item, 'voucherId', 'id', 'txn_id', 'voucherCode') ?? 'unknown'),
    }));

    return NextResponse.json(
      {
        success: true,
        data: normalizedTransactions,
        summary: buildSummary(normalizedTransactions),
      },
      { status: 200 }
    );
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Proxy request failed',
      },
      { status: 500 }
    );
  }
}
