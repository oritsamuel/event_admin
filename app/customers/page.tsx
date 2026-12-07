"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { CustomerBookingDto, CustomerDto, CustomersDto } from "../../lib/event-api-types";

type CustomerBooking = {
  id: string;
  eventName: string;
  voucherId: string;
  bookingDate: string;
  ticketType: string;
  quantity: number;
  totalPrice: number;
  status: string;
};

type Customer = {
  id: string;
  name: string;
  phone: string;
  bookings: number;
  tickets: number;
  redeemedTickets: number | null;
  totalSpent: number;
  lastBooking: string;
};

type CustomerSortField = "name" | "bookings" | "tickets" | "totalSpent" | "lastBooking";

type ApiPayload<T> = {
  success?: unknown;
  data?: T | null;
  error?: unknown;
};

function valueFor(value: unknown, ...keys: string[]) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const actualKey = Object.keys(record).find((key) =>
    keys.some((wanted) => wanted.toLowerCase() === key.toLowerCase())
  );
  return actualKey ? record[actualKey] : undefined;
}

function textFor(record: unknown, ...keys: string[]) {
  const value = valueFor(record, ...keys);
  return value === null || value === undefined ? "" : String(value).trim();
}

function numberFor(record: unknown, ...keys: string[]) {
  const value = Number(valueFor(record, ...keys));
  return Number.isFinite(value) ? value : 0;
}

function formatCurrency(value: number) {
  return `${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB`;
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : new Intl.DateTimeFormat("en-US", { month: "numeric", day: "numeric", year: "numeric" }).format(date);
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "?";
}

function normalizeCustomer(dto: CustomerDto): Customer {
  const redeemedTickets = valueFor(dto, "RedeemedTickets");
  return {
    id: textFor(dto, "CustomerId"),
    name: textFor(dto, "Name") || "Unknown customer",
    phone: textFor(dto, "Phone"),
    bookings: numberFor(dto, "Bookings"),
    tickets: numberFor(dto, "Tickets"),
    redeemedTickets: redeemedTickets === null || redeemedTickets === undefined ? null : numberFor(dto, "RedeemedTickets"),
    totalSpent: numberFor(dto, "TotalSpent"),
    lastBooking: textFor(dto, "LastBooking"),
  };
}

function normalizeCustomerPage(dto: CustomersDto | null) {
  const rawItems = valueFor(dto, "Items");
  const items = Array.isArray(rawItems)
    ? rawItems.filter((item): item is CustomerDto => !!item && typeof item === "object").map(normalizeCustomer)
    : [];

  return {
    totalBuyers: numberFor(dto, "TotalBuyers"),
    repeatBuyers: numberFor(dto, "RepeatBuyers"),
    totalCount: numberFor(dto, "TotalCount"),
    items,
  };
}

function normalizeBookings(value: unknown): CustomerBooking[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is CustomerBookingDto => !!entry && typeof entry === "object")
    .map((booking, index) => {
      const state = textFor(booking, "State") || "Unknown";
      return {
        id: textFor(booking, "VoucherId") || `booking-${index}`,
        voucherId: textFor(booking, "VoucherId"),
        eventName: textFor(booking, "EventName") || "Event details unavailable",
        bookingDate: textFor(booking, "IssuedDate"),
        ticketType: textFor(booking, "TicketType") || "Ticket",
        quantity: numberFor(booking, "Quantity"),
        totalPrice: numberFor(booking, "Amount"),
        status: state.toLowerCase() === "prepared" ? "Booked" : state,
      };
    });
}

export default function CustomersPage() {
  const router = useRouter();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [sortBy, setSortBy] = useState<CustomerSortField>("totalSpent");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [totalBuyers, setTotalBuyers] = useState(0);
  const [repeatBuyers, setRepeatBuyers] = useState(0);
  const pageSize = 25;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [bookings, setBookings] = useState<CustomerBooking[]>([]);
  const [bookingsLoading, setBookingsLoading] = useState(false);
  const [bookingsError, setBookingsError] = useState("");

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(timeout);
  }, [search]);

  useEffect(() => {
    if (search.trim() !== debouncedSearch) return;
    let active = true;

    async function loadCustomers() {
      setLoading(true);
      setError("");
      try {
        const sessionResponse = await fetch("/api/auth/session", { cache: "no-store" });
        if (!sessionResponse.ok) {
          router.replace("/login");
          return;
        }

        const parameters = new URLSearchParams({
          page: String(page),
          pageSize: String(pageSize),
          sortBy,
          sortDir,
        });
        if (debouncedSearch) parameters.set("search", debouncedSearch);
        const response = await fetch(`/api/event/get_customers?${parameters}`, { cache: "no-store" });
        const payload: ApiPayload<CustomersDto> | null = await response.json().catch(() => null);
        if (response.status === 401) {
          router.replace("/login");
          return;
        }
        if (!response.ok || payload?.success !== true || payload.data === undefined) {
          throw new Error(typeof payload?.error === "string" ? payload.error : "Unable to load customer data.");
        }

        if (active) {
          const result = normalizeCustomerPage(payload.data);
          setCustomers(result.items);
          setTotalCount(result.totalCount);
          setTotalBuyers(result.totalBuyers);
          setRepeatBuyers(result.repeatBuyers);
          setSelectedCustomerId((current) => result.items.some((customer) => customer.id === current)
            ? current
            : result.items[0]?.id ?? "");
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load customer data.");
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadCustomers();
    return () => {
      active = false;
    };
  }, [debouncedSearch, page, pageSize, router, search, sortBy, sortDir]);

  const selectedCustomer = customers.find((customer) => customer.id === selectedCustomerId) ?? null;
  const activeCustomerId = selectedCustomer?.id;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  useEffect(() => {
    if (!activeCustomerId) return;
    const customerId = activeCustomerId;

    let active = true;
    async function loadBookings() {
      setBookings([]);
      setBookingsLoading(true);
      setBookingsError("");
      try {
        const response = await fetch(`/api/event/get_customer_bookings?customerId=${encodeURIComponent(customerId)}`, { cache: "no-store" });
        const payload: ApiPayload<CustomerBookingDto[]> | null = await response.json().catch(() => null);
        if (response.status === 401) {
          router.replace("/login");
          return;
        }
        if (!response.ok || payload?.success !== true) {
          throw new Error(typeof payload?.error === "string" ? payload.error : "Unable to load booking history.");
        }
        if (active) setBookings(normalizeBookings(payload.data));
      } catch (loadError) {
        if (active) setBookingsError(loadError instanceof Error ? loadError.message : "Unable to load booking history.");
      } finally {
        if (active) setBookingsLoading(false);
      }
    }

    void loadBookings();
    return () => {
      active = false;
    };
  }, [activeCustomerId, router]);

  function changeSort(field: CustomerSortField) {
    setPage(1);
    if (sortBy === field) {
      setSortDir((direction) => direction === "asc" ? "desc" : "asc");
    } else {
      setSortBy(field);
      setSortDir(field === "name" ? "asc" : "desc");
    }
  }

  function sortHeading(field: CustomerSortField, label: string) {
    const direction = sortBy === field ? sortDir === "asc" ? "ascending" : "descending" : "none";
    const indicator = sortBy === field ? sortDir === "asc" ? " ↑" : " ↓" : "";
    return (
      <th aria-sort={direction}>
        <button type="button" className="customers-sort-button" onClick={() => changeSort(field)}>
          {label}{indicator}
        </button>
      </th>
    );
  }

  return (
    <div className="customers-page">
      <header className="customers-page-header">
        <h1>Your <span>Customers</span></h1>
        <p>{totalBuyers.toLocaleString()} ticket buyers · {repeatBuyers.toLocaleString()} have booked more than once.</p>
      </header>

      {loading ? (
        <div className="customers-state" role="status">Loading customers...</div>
      ) : error ? (
        <div className="customers-state customers-error" role="alert">{error}</div>
      ) : (
        <div className="customers-workspace">
          <section className="customers-list-panel" aria-label="Customer list">
            <label className="customers-search">
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></svg>
              <input
                type="search"
                value={search}
                maxLength={100}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                placeholder="Search by name or phone..."
                aria-label="Search customers by name or phone"
              />
            </label>

            <div className="customers-table-scroll">
              <table className="customers-table">
                <thead>
                  <tr>
                    {sortHeading("name", "Customer")}
                    <th>Redeemed</th>
                    {sortHeading("tickets", "Total tickets")}
                    {sortHeading("totalSpent", "Total spent")}
                    {sortHeading("lastBooking", "Last booking")}
                  </tr>
                </thead>
                <tbody>
                  {customers.length === 0 ? (
                    <tr>
                      <td className="customers-no-results" colSpan={5}>
                        {debouncedSearch ? "No customers match your search." : "No customers found for this branch."}
                      </td>
                    </tr>
                  ) : customers.map((customer) => (
                    <tr
                      key={customer.id}
                      className={selectedCustomer?.id === customer.id ? "is-selected" : ""}
                      tabIndex={0}
                      aria-pressed={selectedCustomer?.id === customer.id}
                      onClick={() => setSelectedCustomerId(customer.id)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          setSelectedCustomerId(customer.id);
                        }
                      }}
                    >
                      <td className="customers-person-cell">
                        <strong>{customer.name}</strong>
                        <span>{customer.phone || "Phone unavailable"}</span>
                      </td>
                      <td>{customer.redeemedTickets === null ? "—" : customer.redeemedTickets.toLocaleString()}</td>
                      <td>{customer.tickets.toLocaleString()}</td>
                      <td className="customers-spend">{formatCurrency(customer.totalSpent)}</td>
                      <td>{customer.lastBooking ? formatDate(customer.lastBooking) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="customers-pagination">
              <span>{totalCount === 0 ? "No customers" : `Showing ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, totalCount)} of ${totalCount}`}</span>
              <div>
                <button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1}>Previous</button>
                <span>{page} / {totalPages}</span>
                <button type="button" onClick={() => setPage((current) => Math.min(totalPages, current + 1))} disabled={page >= totalPages}>Next</button>
              </div>
            </div>
          </section>

          {selectedCustomer && (
            <aside className="customer-detail-panel" aria-label={`Details for ${selectedCustomer.name}`}>
              <div className="customer-profile">
                <div className="customer-avatar" aria-hidden="true">{initials(selectedCustomer.name)}</div>
                <div className="customer-profile-copy">
                  <h2>{selectedCustomer.name}</h2>
                  <p>{selectedCustomer.phone || "Phone unavailable"}</p>
                </div>
              </div>

              <div className="customer-lifetime-stats">
                <div><span>Lifetime spend</span><strong>{formatCurrency(selectedCustomer.totalSpent)}</strong></div>
                <div><span>Bookings</span><strong>{selectedCustomer.bookings.toLocaleString()}</strong></div>
                <div><span>Tickets</span><strong>{selectedCustomer.tickets.toLocaleString()}</strong></div>
              </div>

              <div className="customer-history">
                <h3>Booking history</h3>
                {bookingsLoading ? (
                  <p className="customer-history-empty" role="status">Loading booking history...</p>
                ) : bookingsError ? (
                  <p className="customer-history-empty customers-error" role="alert">{bookingsError}</p>
                ) : bookings.length === 0 ? (
                  <p className="customer-history-empty">No bookings found.</p>
                ) : bookings.map((booking) => (
                  <article className="customer-booking" key={booking.id}>
                    <div className="customer-booking-main">
                      <strong>{booking.eventName}</strong>
                      <span>{booking.voucherId || "Voucher unavailable"} · {formatDate(booking.bookingDate)} · {booking.quantity} × {booking.ticketType}</span>
                    </div>
                    <div className="customer-booking-meta">
                      <strong>{formatCurrency(booking.totalPrice)}</strong>
                      <span className={`customer-booking-status ${booking.status.toLowerCase().includes("redeem") ? "is-redeemed" : ""}`}>
                        {booking.status}
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}