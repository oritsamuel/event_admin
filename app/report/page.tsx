"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { SalesReportDto } from "../../lib/event-api-types";

type DailyRevenue = {
  date: Date;
  revenue: number;
  tickets: number;
};

type EventPerformance = {
  code: string;
  name: string;
  organizer: string;
  sold: number;
  redeemed: number;
  revenue: number;
  sellThroughPercent: number;
};

type TicketTier = {
  name: string;
  tickets: number;
  revenue: number;
  percentage: number;
  avgPrice: number;
};

type PaymentChannel = {
  name: string;
  payments: number;
  revenue: number;
  percentage: number;
};

type SalesReportView = {
  revenue: number;
  tickets: number;
  bookings: number;
  averageOrder: number;
  dailyRevenue: DailyRevenue[];
  events: EventPerformance[];
  tiers: TicketTier[];
  paymentChannels: PaymentChannel[];
};

type Transaction = Record<string, unknown>;

const REPORT_RANGES = [7, 14, 30] as const;

function recordOf(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function fieldOf(value: unknown, name: string) {
  const record = recordOf(value);
  const actualKey = record && Object.keys(record).find((key) => key.toLowerCase() === name.toLowerCase());
  return actualKey && record ? record[actualKey] : undefined;
}

function textField(value: unknown, name: string) {
  const field = fieldOf(value, name);
  return field === null || field === undefined ? "" : String(field).trim();
}

function numberField(value: unknown, name: string) {
  const field = Number(fieldOf(value, name));
  return Number.isFinite(field) ? field : 0;
}

function listField(value: unknown, name: string) {
  const field = fieldOf(value, name);
  return Array.isArray(field) ? field : [];
}

function bookingDateFor(transaction: Transaction) {
  const value = ["BookingDateTime", "IssuedDate", "CreatedDate"]
    .map((name) => textField(transaction, name))
    .find(Boolean);
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

function isCancellation(transaction: Transaction) {
  return ["State", "LastStateDesc", "StatusName", "Status"]
    .some((name) => textField(transaction, name).toLowerCase().includes("cancel"));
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
                <title>{`${day.date.toLocaleDateString("en-US", { month: "short", day: "numeric" })}: ${formatCurrency(day.revenue)} · ${day.tickets} tickets`}</title>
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

function normalizeSalesReport(dto: SalesReportDto | null): SalesReportView {
  const summary = fieldOf(dto, "Summary");
  const dailyRevenue = listField(dto, "DailyRevenue").flatMap((entry) => {
    const date = new Date(textField(entry, "Date"));
    return Number.isNaN(date.getTime()) ? [] : [{
      date,
      revenue: numberField(entry, "Revenue"),
      tickets: numberField(entry, "Tickets"),
    }];
  });

  return {
    revenue: numberField(summary, "Revenue"),
    tickets: numberField(summary, "Tickets"),
    bookings: numberField(summary, "Bookings"),
    averageOrder: numberField(summary, "AvgOrder"),
    dailyRevenue,
    events: listField(dto, "Events").map((event) => ({
      code: textField(event, "EventCode"),
      name: textField(event, "EventName") || "Event details unavailable",
      organizer: textField(event, "OrganizerName"),
      sold: numberField(event, "Sold"),
      redeemed: numberField(event, "Redeemed"),
      revenue: numberField(event, "Revenue"),
      sellThroughPercent: numberField(event, "SellThroughPercent"),
    })),
    tiers: listField(dto, "Tiers").map((tier) => ({
      name: textField(tier, "Name") || "Other",
      tickets: numberField(tier, "Tickets"),
      revenue: numberField(tier, "Revenue"),
      percentage: numberField(tier, "Percentage"),
      avgPrice: numberField(tier, "AvgPrice"),
    })),
    paymentChannels: listField(dto, "PaymentChannels").map((channel) => ({
      name: textField(channel, "Name") || "Unknown",
      payments: numberField(channel, "Payments"),
      revenue: numberField(channel, "Revenue"),
      percentage: numberField(channel, "Percentage"),
    })),
  };
}

export default function ReportsPage() {
  const router = useRouter();
  const [report, setReport] = useState<SalesReportView | null>(null);
  const [companyName, setCompanyName] = useState("");
  const [cancellationTransactions, setCancellationTransactions] = useState<Transaction[] | null>(null);
  const [rangeDays, setRangeDays] = useState<(typeof REPORT_RANGES)[number]>(30);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadCancellationTransactions() {
      try {
        const response = await fetch("/api/event/get_saved_event_txns", { cache: "no-store" });
        if (response.status === 401) {
          router.replace("/login");
          return;
        }

        const payload: { success?: unknown; data?: unknown } | null = await response.json().catch(() => null);
        const transactions = response.ok && payload?.success === true && Array.isArray(payload.data)
          ? payload.data.filter((transaction): transaction is Transaction => !!transaction && typeof transaction === "object" && !Array.isArray(transaction))
          : null;
        if (active) setCancellationTransactions(transactions);
      } catch {
        if (active) setCancellationTransactions(null);
      }
    }

    void loadCancellationTransactions();
    return () => {
      active = false;
    };
  }, [router]);

  useEffect(() => {
    let active = true;

    async function loadReportData() {
      setLoading(true);
      setError("");
      try {
        const [sessionResponse, transactionResponse] = await Promise.all([
          fetch("/api/auth/session", { cache: "no-store" }),
          fetch(`/api/event/get_sales_report?days=${rangeDays}`, { cache: "no-store" }),
        ]);

        if (!sessionResponse.ok) {
          router.replace("/login");
          return;
        }

        const session: { companyName?: unknown } = await sessionResponse.json();
        const payload: { success?: unknown; data?: unknown; error?: unknown } | null = await transactionResponse.json().catch(() => null);
        if (!transactionResponse.ok || payload?.success !== true) {
          throw new Error(typeof payload?.error === "string" ? payload.error : "Unable to load sales report data.");
        }

        if (active) {
          setCompanyName(String(session.companyName ?? "").trim());
          const dto = payload.data && typeof payload.data === "object" ? payload.data as SalesReportDto : null;
          setReport(normalizeSalesReport(dto));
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
  }, [rangeDays, router]);

  const totalRevenue = report?.revenue ?? 0;
  const totalTickets = report?.tickets ?? 0;
  const totalBookings = report?.bookings ?? 0;
  const averageOrder = report?.averageOrder ?? 0;
  const dailyRevenue = report?.dailyRevenue ?? [];
  const events = report?.events ?? [];
  const tiers = report?.tiers ?? [];
  const paymentChannels = report?.paymentChannels ?? [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const rangeStart = new Date(today);
  rangeStart.setDate(today.getDate() - rangeDays + 1);
  const rangeEnd = new Date(today.getTime() + 24 * 60 * 60 * 1000);
  const cancellations = cancellationTransactions?.filter((transaction) => {
    const date = bookingDateFor(transaction);
    return !!date && date >= rangeStart && date < rangeEnd && isCancellation(transaction);
  }).length ?? null;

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
                <div><span>Cancellations</span><strong>{cancellations === null ? "—" : cancellations.toLocaleString()}</strong></div>
              </div>
            </div>
            {dailyRevenue.length === 0 ? (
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
                      <tr key={`${event.code}-${event.name}`}>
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
                  ) : tiers.map((tier) => (
                      <div className="sales-tier" key={tier.name}>
                        <div className="sales-tier-heading"><strong>{tier.name}</strong><b>{tier.percentage.toFixed(1)}%</b></div>
                        <div className="sales-tier-track" aria-hidden="true"><span style={{ width: `${Math.min(100, Math.max(0, tier.percentage))}%` }} /></div>
                        <p>{tier.tickets.toLocaleString()} tickets · {formatCurrency(tier.revenue)} · {formatCurrency(tier.avgPrice)} avg.</p>
                      </div>
                    ))}
                </div>
              </section>

              <section className="sales-report-panel sales-payment-panel" aria-labelledby="payment-channel-title">
                <header className="sales-report-panel-header"><h2 id="payment-channel-title">By payment channel</h2></header>
                <div className="sales-payment-list">
                  {paymentChannels.length === 0 ? (
                    <p className="sales-report-empty">No payment channels in this period.</p>
                  ) : paymentChannels.map((channel) => (
                      <div className="sales-payment" key={channel.name}>
                        <div className="sales-payment-heading">
                          <strong>{channel.name}</strong>
                          <b>{formatCurrency(channel.revenue)} · {channel.payments.toLocaleString()} payments · {channel.percentage.toFixed(1)}%</b>
                        </div>
                        <div className="sales-payment-track" aria-hidden="true"><span style={{ width: `${Math.min(100, Math.max(0, channel.percentage))}%` }} /></div>
                      </div>
                    ))}
                </div>
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}