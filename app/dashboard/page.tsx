"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

type Transaction = Record<string, unknown>;

type DailyRevenue = {
  date: Date;
  key: string;
  revenue: number;
};

type EventOverview = {
  name: string;
  date: Date;
  venue: string;
  organizer: string;
  tickets: number;
  revenue: number;
};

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

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function formatCurrency(value: number) {
  return `${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB`;
}

function formatShortDate(date: Date) {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(date);
}

function formatAxisValue(value: number) {
  if (value >= 1000) {
    return `${(value / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })}k`;
  }
  return value.toLocaleString("en-US", { maximumFractionDigits: 1 });
}

function buildDailyRevenue(transactions: Transaction[], today: Date): DailyRevenue[] {
  const days = Array.from({ length: 14 }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - 13 + index);
    return { date, key: dateKey(date), revenue: 0 };
  });
  const revenueByDate = new Map(days.map((day) => [day.key, 0]));

  transactions.forEach((transaction) => {
    const issuedDateValue = textFor(transaction, "bookingDateTime", "issuedDate", "createdDate");
    const issuedDate = issuedDateValue ? new Date(issuedDateValue) : null;
    if (!issuedDate || Number.isNaN(issuedDate.getTime())) return;

    const key = dateKey(issuedDate);
    if (revenueByDate.has(key)) {
      revenueByDate.set(key, (revenueByDate.get(key) ?? 0) + numberFor(transaction, "totalPrice", "totalAmount"));
    }
  });

  return days.map((day) => ({ ...day, revenue: revenueByDate.get(day.key) ?? 0 }));
}

function RevenueChart({ days }: { days: DailyRevenue[] }) {
  const width = 1000;
  const height = 250;
  const left = 64;
  const right = 18;
  const top = 14;
  const bottom = 38;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const maximum = Math.max(1, ...days.map((day) => day.revenue));
  const points = days.map((day, index) => ({
    x: left + (plotWidth * index) / Math.max(1, days.length - 1),
    y: top + plotHeight - (day.revenue / maximum) * plotHeight,
  }));
  const linePath = points.map((point, index) => `${index === 0 ? "M" : "L"}${point.x},${point.y}`).join(" ");
  const areaPath = `${linePath} L${points[points.length - 1]?.x ?? left},${top + plotHeight} L${left},${top + plotHeight} Z`;
  const labelIndexes = [0, 3, 6, 9, 13];

  return (
    <div className="overview-chart-wrap">
      <svg className="overview-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Revenue over the last 14 days">
        {[0, 0.25, 0.5, 0.75, 1].map((fraction) => {
          const y = top + plotHeight - fraction * plotHeight;
          return (
            <g key={fraction}>
              <line x1={left} x2={width - right} y1={y} y2={y} className="overview-chart-grid" />
              <text x={left - 10} y={y + 4} textAnchor="end" className="overview-chart-axis-label">
                {formatAxisValue(maximum * fraction)}
              </text>
            </g>
          );
        })}
        <path d={areaPath} className="overview-chart-area" />
        <path d={linePath} className="overview-chart-line" />
        {points.map((point, index) => (
          <circle key={days[index].key} cx={point.x} cy={point.y} r="2.5" className="overview-chart-point" />
        ))}
        {labelIndexes.map((index) => (
          <text
            key={days[index].key}
            x={points[index].x}
            y={height - 10}
            textAnchor={index === 0 ? "start" : index === 13 ? "end" : "middle"}
            className="overview-chart-axis-label"
          >
            {formatShortDate(days[index].date)}
          </text>
        ))}
      </svg>
    </div>
  );
}

function summarizeEvents(transactions: Transaction[]): EventOverview[] {
  const events = new Map<string, EventOverview>();

  transactions.forEach((transaction) => {
    const name = textFor(transaction, "eventName", "event_name", "event");
    const eventDateValue = textFor(transaction, "eventDateTime", "eventStartDate", "event_date");
    const date = eventDateValue ? new Date(eventDateValue) : null;
    if (!name || !date || Number.isNaN(date.getTime())) return;

    const key = `${name.toLowerCase()}-${dateKey(date)}`;
    const event = events.get(key) ?? {
      name,
      date,
      venue: textFor(transaction, "eventVenueSpecificAddress", "venue", "hallName", "location"),
      organizer: textFor(transaction, "eventOrganizerName", "eventOrganizer", "organizer_name"),
      tickets: 0,
      revenue: 0,
    };
    event.tickets += numberFor(transaction, "quantity", "qty") || 1;
    event.revenue += numberFor(transaction, "totalPrice", "totalAmount");
    events.set(key, event);
  });

  return [...events.values()].sort((first, second) => second.date.getTime() - first.date.getTime());
}

export default function DashboardPage() {
  const router = useRouter();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [apiRedeemedTickets, setApiRedeemedTickets] = useState<number | null>(null);
  const [companyName, setCompanyName] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadDashboard() {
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
          throw new Error(payload?.error || "Unable to load dashboard transactions.");
        }

        if (active) {
          setCompanyName(String(session.companyName ?? "").trim());
          setTransactions(payload.data as Transaction[]);
          const redeemedTotal = Number(payload.summary?.totalRedeemed);
          setApiRedeemedTickets(Number.isFinite(redeemedTotal) ? redeemedTotal : null);
          setError("");
        }
      } catch (loadError) {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : "Unable to load dashboard data.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadDashboard();
    return () => {
      active = false;
    };
  }, [router]);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayKey = dateKey(today);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const dailyRevenue = buildDailyRevenue(transactions, today);
  const todayRevenue = dailyRevenue.find((day) => day.key === todayKey)?.revenue ?? 0;
  const yesterdayRevenue = dailyRevenue.find((day) => day.key === dateKey(yesterday))?.revenue ?? 0;
  const last14DayRevenue = dailyRevenue.reduce((sum, day) => sum + day.revenue, 0);
  const todayTickets = transactions
    .filter((transaction) => {
      const issuedDate = new Date(textFor(transaction, "bookingDateTime", "issuedDate", "createdDate"));
      return !Number.isNaN(issuedDate.getTime()) && dateKey(issuedDate) === todayKey;
    })
    .reduce((sum, transaction) => sum + (numberFor(transaction, "quantity", "qty") || 1), 0);
  const totalTickets = transactions.reduce((sum, transaction) => sum + (numberFor(transaction, "quantity", "qty") || 1), 0);
  const locallyRedeemedTickets = transactions
    .filter((transaction) => textFor(transaction, "status", "state", "statusName").toLowerCase().includes("redeem"))
    .reduce((sum, transaction) => sum + (numberFor(transaction, "quantity", "qty") || 1), 0);
  const redeemedTickets = apiRedeemedTickets ?? locallyRedeemedTickets;
  const revenueChange = yesterdayRevenue > 0 ? ((todayRevenue - yesterdayRevenue) / yesterdayRevenue) * 100 : null;
  const events = summarizeEvents(transactions);

  return (
    <div className="organizer-dashboard">
      <header className="organizer-dashboard-header">
        <div>
          <h1>Organizer <span>Overview</span></h1>
          <p>{new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(new Date())} · all events{companyName ? ` for ${companyName}` : ""}</p>
        </div>
      </header>

      {loading ? (
        <div className="overview-state" role="status">Loading dashboard data...</div>
      ) : error ? (
        <div className="overview-state overview-error" role="alert">{error}</div>
      ) : (
        <>
          <section className="overview-revenue-panel" aria-labelledby="overview-revenue-title">
            <div className="overview-revenue-header">
              <div className="overview-revenue-total">
                <p id="overview-revenue-title">Revenue · last 14 days</p>
                <strong>{formatCurrency(last14DayRevenue)}</strong>
              </div>
              <div className="overview-top-metrics">
                <div className="overview-top-metric">
                  <span>Today</span>
                  <strong>{formatCurrency(todayRevenue)}</strong>
                  <small className={revenueChange !== null && revenueChange > 0 ? "is-up" : ""}>
                    {revenueChange === null
                      ? "No sales yesterday"
                      : `${revenueChange > 0 ? "↑ " : ""}${Math.abs(revenueChange).toFixed(1)}% vs yesterday`}
                  </small>
                </div>
                <div className="overview-top-metric">
                  <span>Tickets</span>
                  <strong>{totalTickets.toLocaleString()}</strong>
                  <small>{todayTickets.toLocaleString()} today · {redeemedTickets.toLocaleString()} redeemed</small>
                </div>
              </div>
            </div>
            <RevenueChart days={dailyRevenue} />
          </section>

          <section className="overview-events-panel" aria-labelledby="overview-events-title">
            <div className="overview-events-header">
              <h2 id="overview-events-title">All events</h2>
              <Link href="/event-tickets">All tickets <span aria-hidden="true">→</span></Link>
            </div>

            {events.length === 0 ? (
              <p className="overview-empty">No events in the current transaction data.</p>
            ) : (
              <div className="overview-event-list">
                {events.map((event) => (
                  <article className="overview-event-row" key={`${event.name}-${dateKey(event.date)}`}>
                    <div className="overview-event-date">
                      <span>{new Intl.DateTimeFormat("en-US", { month: "short" }).format(event.date)}</span>
                      <strong>{event.date.getDate()}</strong>
                    </div>
                    <div className="overview-event-name">
                      <strong>{event.name}</strong>
                      <span>{[event.venue, event.organizer].filter(Boolean).join(" · ") || "Event details unavailable"}</span>
                    </div>
                    <div className="overview-event-tickets">
                      <span>Tickets sold</span>
                      <strong>{event.tickets.toLocaleString()}</strong>
                    </div>
                    <div className="overview-event-revenue">{formatCurrency(event.revenue)}</div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}