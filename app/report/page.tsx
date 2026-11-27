"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

type Transaction = Record<string, unknown>;

type DailyRevenue = {
  date: Date;
  revenue: number;
};

type EventPerformance = {
  name: string;
  organizer: string;
  sold: number;
  redeemed: number;
  revenue: number;
};

type TicketTier = {
  name: string;
  tickets: number;
  revenue: number;
};

type PaymentChannel = {
  name: string;
  payments: number;
  revenue: number;
};

const REPORT_RANGES = [7, 14, 30] as const;

function valueFor(transaction: Transaction, ...keys: string[]) {
  const actualKey = Object.keys(transaction).find((key) =>
    keys.some((wanted) => wanted.toLowerCase() === key.toLowerCase())
  );
  return actualKey ? transaction[actualKey] : undefined;
}

function textFor(transaction: Transaction, ...keys: string[]) {
  const value = valueFor(transaction, ...keys);
  return value === null || value === undefined ? "" : String(value).trim();
}

function numberFor(transaction: Transaction, ...keys: string[]) {
  const value = Number(valueFor(transaction, ...keys));
  return Number.isFinite(value) ? value : 0;
}

function formatCurrency(value: number) {
  return `${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB`;
}

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function formatAxisValue(value: number) {
  if (value >= 1000) {
    return `${(value / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })}k`;
  }
  return value.toLocaleString("en-US", { maximumFractionDigits: 1 });
}

function reportDate(transaction: Transaction) {
  const value = textFor(transaction, "bookingDateTime", "issuedDate", "createdDate");
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

function buildDailyRevenue(transactions: Transaction[], rangeDays: number, today: Date): DailyRevenue[] {
  const days = Array.from({ length: rangeDays }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - rangeDays + 1 + index);
    return { date, revenue: 0 };
  });
  const revenueByDate = new Map(days.map((day) => [dateKey(day.date), 0]));

  transactions.forEach((transaction) => {
    const date = reportDate(transaction);
    if (!date) return;
    const key = dateKey(date);
    if (revenueByDate.has(key)) {
      revenueByDate.set(key, (revenueByDate.get(key) ?? 0) + numberFor(transaction, "totalPrice", "totalAmount"));
    }
  });

  return days.map((day) => ({ ...day, revenue: revenueByDate.get(dateKey(day.date)) ?? 0 }));
}

function RevenueBars({ data }: { data: DailyRevenue[] }) {
  const width = 1000;
  const height = 220;
  const left = 55;
  const right = 12;
  const top = 10;
  const bottom = 32;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const maximum = Math.max(1, ...data.map((day) => day.revenue));
  const slot = plotWidth / Math.max(data.length, 1);
  const barWidth = Math.min(24, slot * 0.64);
  const labelIndexes = Array.from({ length: Math.min(6, data.length) }, (_, index) =>
    Math.round(index * (data.length - 1) / Math.max(1, Math.min(6, data.length) - 1))
  );

  return (
    <div className="sales-chart-wrap">
      <svg className="sales-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Daily revenue for selected period">
        {[0, 0.25, 0.5, 0.75, 1].map((fraction) => {
          const y = top + plotHeight - fraction * plotHeight;
          return (
            <g key={fraction}>
              <line x1={left} x2={width - right} y1={y} y2={y} className="sales-chart-grid" />
              <text x={left - 9} y={y + 4} textAnchor="end" className="sales-chart-label">{formatAxisValue(maximum * fraction)}</text>
            </g>
          );
        })}
        {data.map((day, index) => {
          const barHeight = (day.revenue / maximum) * plotHeight;
          const x = left + index * slot + (slot - barWidth) / 2;
          const y = top + plotHeight - barHeight;
          return (
            <g key={dateKey(day.date)}>
              <rect x={x} y={y} width={barWidth} height={barHeight} rx="2" className="sales-chart-bar">
                <title>{`${day.date.toLocaleDateString("en-US", { month: "short", day: "numeric" })}: ${formatCurrency(day.revenue)}`}</title>
              </rect>
              {labelIndexes.includes(index) && (
                <text x={x + barWidth / 2} y={height - 8} textAnchor="middle" className="sales-chart-label">
                  {day.date.toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function buildEventPerformance(transactions: Transaction[]): EventPerformance[] {
  const events = new Map<string, EventPerformance>();
  transactions.forEach((transaction) => {
    const name = textFor(transaction, "eventName", "event_name", "event") || "Event details unavailable";
    const organizer = textFor(transaction, "eventOrganizerName", "eventOrganizer", "organizer_name");
    const key = `${name.toLowerCase()}-${organizer.toLowerCase()}`;
    const event = events.get(key) ?? { name, organizer, sold: 0, redeemed: 0, revenue: 0 };
    const quantity = numberFor(transaction, "quantity", "qty") || 1;
    const status = textFor(transaction, "status", "state", "lastStateDesc").toLowerCase();
    event.sold += quantity;
    if (status.includes("redeem")) event.redeemed += quantity;
    event.revenue += numberFor(transaction, "totalPrice", "totalAmount");
    events.set(key, event);
  });

  return [...events.values()].sort((first, second) => second.revenue - first.revenue);
}

function buildTicketTiers(transactions: Transaction[]): TicketTier[] {
  const tiers = new Map<string, TicketTier>();
  transactions.forEach((transaction) => {
    const name = textFor(transaction, "ticketType", "ticket_type") || "Other";
    const tier = tiers.get(name) ?? { name, tickets: 0, revenue: 0 };
    tier.tickets += numberFor(transaction, "quantity", "qty") || 1;
    tier.revenue += numberFor(transaction, "totalPrice", "totalAmount");
    tiers.set(name, tier);
  });

  const order = ["Regular", "VIP", "VVIP"];
  return [...tiers.values()].sort((first, second) => {
    const firstOrder = order.indexOf(first.name);
    const secondOrder = order.indexOf(second.name);
    if (firstOrder < 0 && secondOrder < 0) return second.tickets - first.tickets;
    return (firstOrder < 0 ? order.length : firstOrder) - (secondOrder < 0 ? order.length : secondOrder);
  });
}

function buildPaymentChannels(transactions: Transaction[]): PaymentChannel[] {
  const channels = new Map<string, PaymentChannel>();
  transactions.forEach((transaction) => {
    const name = textFor(transaction, "paymentMethod", "payment_method", "paymentChannel", "payment_channel") || "Unknown";
    const channel = channels.get(name) ?? { name, payments: 0, revenue: 0 };
    channel.payments += 1;
    channel.revenue += numberFor(transaction, "totalPrice", "totalAmount");
    channels.set(name, channel);
  });

  return [...channels.values()].sort((first, second) => second.revenue - first.revenue);
}

function isCancellation(transaction: Transaction) {
  return [
    textFor(transaction, "state"),
    textFor(transaction, "lastStateDesc"),
    textFor(transaction, "statusName"),
    textFor(transaction, "Status"),
  ].some((status) => status.toLowerCase().includes("cancel"));
}

export default function ReportsPage() {
  const router = useRouter();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [companyName, setCompanyName] = useState("");
  const [rangeDays, setRangeDays] = useState<(typeof REPORT_RANGES)[number]>(30);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadReportData() {
      try {
        const [sessionResponse, transactionResponse] = await Promise.all([
          fetch("/api/auth/session", { cache: "no-store" }),
          fetch(`/api/event/get_saved_event_txns?t=${Date.now()}`, { cache: "no-store" }),
        ]);

        if (!sessionResponse.ok) {
          router.replace("/login");
          return;
        }

        const session = await sessionResponse.json();
        const payload = await transactionResponse.json().catch(() => null);
        if (!transactionResponse.ok || payload?.success !== true || !Array.isArray(payload.data)) {
          throw new Error(payload?.error || "Unable to load sales report data.");
        }

        if (active) {
          setCompanyName(String(session.companyName ?? "").trim());
          setTransactions(payload.data as Transaction[]);
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load sales report data.");
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadReportData();
    return () => {
      active = false;
    };
  }, [router]);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const rangeStart = new Date(today);
  rangeStart.setDate(today.getDate() - rangeDays + 1);
  const filteredTransactions = transactions.filter((transaction) => {
    const date = reportDate(transaction);
    return !!date && date >= rangeStart && date < new Date(today.getTime() + 24 * 60 * 60 * 1000);
  });
  const dailyRevenue = buildDailyRevenue(filteredTransactions, rangeDays, today);
  const totalRevenue = filteredTransactions.reduce((sum, transaction) => sum + numberFor(transaction, "totalPrice", "totalAmount"), 0);
  const totalTickets = filteredTransactions.reduce((sum, transaction) => sum + (numberFor(transaction, "quantity", "qty") || 1), 0);
  const totalBookings = filteredTransactions.length;
  const averageOrder = totalBookings ? totalRevenue / totalBookings : 0;
  const cancellations = filteredTransactions.filter(isCancellation).length;
  const events = buildEventPerformance(filteredTransactions);
  const tiers = buildTicketTiers(filteredTransactions);
  const tierTotal = tiers.reduce((sum, tier) => sum + tier.tickets, 0);
  const paymentChannels = buildPaymentChannels(filteredTransactions);
  const paymentTotal = paymentChannels.reduce((sum, channel) => sum + channel.revenue, 0);

  function exportReport() {
    const rows = [
      ["Date", "Event", "Ticket type", "Tickets", "Revenue", "Status"],
      ...filteredTransactions.map((transaction) => [
        textFor(transaction, "bookingDateTime", "issuedDate", "createdDate"),
        textFor(transaction, "eventName", "event_name", "event"),
        textFor(transaction, "ticketType", "ticket_type"),
        String(numberFor(transaction, "quantity", "qty") || 1),
        String(numberFor(transaction, "totalPrice", "totalAmount")),
        textFor(transaction, "status", "state", "lastStateDesc"),
      ]),
    ];
    const csv = rows.map((row) => row.map((field) => `"${field.replaceAll('"', '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `sales-report-${rangeDays}-days.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="sales-reports-page">
      <header className="sales-reports-header">
        <div>
          <h1>Sales <span>Reports</span></h1>
          <p>Performance across events, tiers and time{companyName ? ` · ${companyName}` : ""}.</p>
        </div>
        <div className="sales-report-actions">
          <div className="sales-range-control" role="group" aria-label="Report date range">
            {REPORT_RANGES.map((days) => (
              <button key={days} type="button" className={rangeDays === days ? "is-active" : ""} aria-pressed={rangeDays === days} onClick={() => setRangeDays(days)}>
                {days} days
              </button>
            ))}
          </div>
          <button type="button" className="sales-export-button" onClick={exportReport} disabled={loading || !!error}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v11m0 0 4-4m-4 4-4-4" /><path d="M5 15v4h14v-4" /></svg>
            Export
          </button>
        </div>
      </header>

      {loading ? (
        <div className="sales-report-state" role="status">Loading sales report...</div>
      ) : error ? (
        <div className="sales-report-state sales-report-error" role="alert">{error}</div>
      ) : (
        <>
          <section className="sales-revenue-panel" aria-labelledby="sales-revenue-title">
            <div className="sales-revenue-header">
              <div>
                <p id="sales-revenue-title">Revenue in the last {rangeDays} days</p>
                <strong>{formatCurrency(totalRevenue)}</strong>
              </div>
              <div className="sales-summary-metrics">
                <div><span>Tickets</span><strong>{totalTickets.toLocaleString()}</strong></div>
                <div><span>Bookings</span><strong>{totalBookings.toLocaleString()}</strong></div>
                <div><span>Avg. order</span><strong>{formatCurrency(averageOrder)}</strong></div>
                <div><span>Cancellations</span><strong>{cancellations.toLocaleString()}</strong></div>
              </div>
            </div>
            {filteredTransactions.length === 0 ? (
              <p className="sales-report-empty">No transactions in this date range.</p>
            ) : (
              <RevenueBars data={dailyRevenue} />
            )}
          </section>

          <div className="sales-report-breakdown">
            <section className="sales-report-panel" aria-labelledby="event-performance-title">
              <header className="sales-report-panel-header"><h2 id="event-performance-title">Event performance</h2></header>
              <div className="sales-report-table-scroll">
                <table className="sales-report-table">
                  <thead>
                    <tr><th>Event</th><th>Sold</th><th>Redeemed</th><th>Revenue</th></tr>
                  </thead>
                  <tbody>
                    {events.length === 0 ? (
                      <tr><td className="sales-report-no-rows" colSpan={4}>No event performance data for this period.</td></tr>
                    ) : events.map((event) => (
                      <tr key={`${event.name}-${event.organizer}`}>
                        <td className="sales-report-event-cell"><strong>{event.name}</strong><span>{event.organizer || "Organizer unavailable"}</span></td>
                        <td>{event.sold.toLocaleString()}</td>
                        <td>{event.redeemed.toLocaleString()} / {event.sold.toLocaleString()}</td>
                        <td className="sales-report-event-revenue">{formatCurrency(event.revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <div className="sales-report-right-rail">
              <section className="sales-report-panel sales-tier-panel" aria-labelledby="ticket-tier-title">
                <header className="sales-report-panel-header"><h2 id="ticket-tier-title">Ticket tier mix</h2></header>
                <div className="sales-tier-list">
                  {tiers.length === 0 ? (
                    <p className="sales-report-empty">No ticket tiers in this period.</p>
                  ) : tiers.map((tier) => {
                    const percentage = tierTotal ? (tier.tickets / tierTotal) * 100 : 0;
                    return (
                      <div className="sales-tier" key={tier.name}>
                        <div className="sales-tier-heading"><strong>{tier.name}</strong><b>{percentage.toFixed(1)}%</b></div>
                        <div className="sales-tier-track" aria-hidden="true"><span style={{ width: `${percentage}%` }} /></div>
                        <p>{tier.tickets.toLocaleString()} tickets · {formatCurrency(tier.revenue)}</p>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="sales-report-panel sales-payment-panel" aria-labelledby="payment-channel-title">
                <header className="sales-report-panel-header"><h2 id="payment-channel-title">By payment channel</h2></header>
                <div className="sales-payment-list">
                  {paymentChannels.length === 0 ? (
                    <p className="sales-report-empty">No payment channels in this period.</p>
                  ) : paymentChannels.map((channel) => {
                    const percentage = paymentTotal ? (channel.revenue / paymentTotal) * 100 : 0;
                    return (
                      <div className="sales-payment" key={channel.name}>
                        <div className="sales-payment-heading">
                          <strong>{channel.name}</strong>
                          <b>{formatCurrency(channel.revenue)} · {channel.payments.toLocaleString()} payments · {percentage.toFixed(1)}%</b>
                        </div>
                        <div className="sales-payment-track" aria-hidden="true"><span style={{ width: `${percentage}%` }} /></div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}