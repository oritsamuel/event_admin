import { NextRequest, NextResponse } from 'next/server';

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
  const company = searchParams.get('company') ?? '813804';
  const branchId = searchParams.get('branchId') ?? '121';
  const event = searchParams.get('event') ?? '3';

  const upstreamUrl = new URL(
    'https://v7-hulubeje.cnetcommerce.com/api/event/get_saved_event_txns'
  );
  upstreamUrl.searchParams.set('company', company);
  upstreamUrl.searchParams.set('branchId', branchId);
  upstreamUrl.searchParams.set('event', event);

  const apiKey = process.env.HULUBEJE_API_KEY;

  if (!apiKey) {
    return NextResponse.json(
      {
        success: false,
        error: 'HULUBEJE_API_KEY is not configured.',
      },
      { status: 500 }
    );
  }

  try {
    const upstreamResponse = await fetch(upstreamUrl.toString(), {
      method: 'GET',
      headers: {
        'x-api-key': apiKey,
        Accept: 'application/json',
      },
      cache: 'no-store',
    });

    const responseText = await upstreamResponse.text();
    const contentType = upstreamResponse.headers.get('content-type') || 'application/json';

    if (!upstreamResponse.ok) {
      return NextResponse.json(
        {
          success: false,
          error: responseText || 'Failed to fetch event transactions',
        },
        { status: upstreamResponse.status }
      );
    }

    const payload = JSON.parse(responseText || '{}');
    const rawTransactions = Array.isArray(payload?.data) ? payload.data : [];
    const normalizedTransactions = rawTransactions.map((item: Record<string, unknown>) => ({
      ...item,
      customerName: item.ticketHolder ?? item.customerName ?? item.name ?? 'N/A',
      customerContact: item.ticketHolderPhone ?? item.customerContact ?? item.contact ?? 'N/A',
      voucherCode: item.voucherCode ?? item.voucher_code ?? 'N/A',
      bookingDateTime: item.issuedDate ?? item.bookingDateTime ?? item.booking_date ?? new Date().toISOString(),
      eventName: item.eventName ?? item.event_name ?? 'N/A',
      eventOrganizer: item.eventOrganizerName ?? item.eventOrganizer ?? 'N/A',
      eventDateTime: item.eventStartDate ?? item.eventDateTime ?? item.event_date ?? new Date().toISOString(),
      paymentPhone: item.ticketHolderPhone ?? item.paymentPhone ?? item.payment_phone ?? 'N/A',
      paymentMethod: item.paymentMethod ?? item.payment_method ?? 'Unknown',
      paymentReference: item.paymentReference ?? item.payment_ref ?? 'N/A',
      totalPrice: Number(item.totalAmount ?? item.totalPrice ?? item.total ?? 0) || 0,
      quantity: Number(item.quantity ?? item.qty ?? 1) || 1,
      status: String(item.status ?? item.state ?? 'Booked'),
      ticketType: String(item.ticketType ?? item.ticket_type ?? 'Regular'),
      invitedToName: item.invitedToName ?? '',
      invitedContact: item.invitedContact ?? '',
      id: String(item.voucherId ?? item.id ?? item.txn_id ?? item.voucherCode ?? 'unknown'),
    }));

    return NextResponse.json(
      {
        success: payload?.isSuccessful ?? true,
        data: normalizedTransactions,
        summary: buildSummary(normalizedTransactions),
      },
      {
        status: 200,
        headers: {
          'content-type': contentType,
        },
      }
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
